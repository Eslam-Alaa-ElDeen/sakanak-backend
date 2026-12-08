import { HydratedDocument, QueryFilter, Types } from "mongoose";
import { GroupRepo } from "../../DB/repositories/group.repo.js";
import { Igroup, Iuser } from "../../common/interface";
import { NotificationTypeEnum, UniversityEnum, escapeRegex } from "../../common/utils/index.js";
import { ConflictException, ForbiddenException, NotFoundException } from "../../common/exception/app.exception.js";
import notificationService from "../notification/notification.service.js";

type UserDoc = HydratedDocument<Iuser>;
type GroupDoc = HydratedDocument<Igroup>;
type Membership = "creator" | "member" | "requested" | "full" | "none";

interface IPerson { _id: Types.ObjectId; fullName: string; image?: string }

const MAX_OWN_GROUPS = 3;
const MAX_PENDING_REQUESTS = 30;
const PERSON_FIELDS = "fullName image";

class CommunityService {
    private readonly groupRepo = new GroupRepo();

    constructor() {}

    private person(user: IPerson) {
        return { _id: user._id, fullName: user.fullName, image: user.image ?? null };
    }

    // the requests (who wants to join) are private to the creator
    private format(group: GroupDoc, user: UserDoc) {
        const members = group.members as unknown as IPerson[];
        const requests = group.requests as unknown as IPerson[];
        const isCreator = group.creatorId.equals(user._id);
        const isFull = members.length >= group.maxMembers;

        let membership: Membership = "none";
        if (isCreator) membership = "creator";
        else if (members.some((member) => member._id.equals(user._id))) membership = "member";
        else if (requests.some((request) => request._id.equals(user._id))) membership = "requested";
        else if (isFull) membership = "full";

        return {
            _id: group._id,
            name: group.name,
            university: group.university,
            area: group.area,
            description: group.description ?? "",
            rentPerPerson: group.rentPerPerson,
            maxMembers: group.maxMembers,
            creatorId: group.creatorId,
            members: members.map((member) => this.person(member)),
            isFull,
            membership,
            ...(isCreator ? { requests: requests.map((request) => this.person(request)) } : {}),
            createdAt: group.createdAt,
        };
    }

    private async findFormatted(groupId: string, user: UserDoc) {
        const group = await this.groupRepo.findOne(
            { _id: groupId },
            { populate: [{ path: "members", select: PERSON_FIELDS }, { path: "requests", select: PERSON_FIELDS }] }
        );
        if (!group) {
            throw new NotFoundException("Group not found");
        }
        return this.format(group, user);
    }

    async create(
        body: { name: string; university: UniversityEnum; area: string; description?: string; rentPerPerson: number; maxMembers: number },
        user: UserDoc
    ) {
        const owned = await this.groupRepo.countDocuments({ creatorId: user._id });
        if (owned >= MAX_OWN_GROUPS) {
            throw new ConflictException(`you can create ${MAX_OWN_GROUPS} groups at most`);
        }

        const group = await this.groupRepo.create({
            data: { ...body, creatorId: user._id, members: [user._id], requests: [] },
        });
        return await this.findFormatted(group._id.toString(), user);
    }

    async list(
        { search, university, page, limit }: { search?: string; university?: UniversityEnum; page?: number; limit?: number },
        user: UserDoc
    ) {
        const filter: QueryFilter<Igroup> = {};
        if (university) filter.university = university;
        if (search) {
            const regex = new RegExp(escapeRegex(search), "i");
            filter.$or = [{ name: regex }, { area: regex }, { description: regex }];
        }

        const { dataInfo, data } = await this.groupRepo.paginate(filter, {
            page: page ?? 1,
            limit: limit ?? 10,
            sort: { createdAt: -1 },
            populate: [{ path: "members", select: PERSON_FIELDS }, { path: "requests", select: PERSON_FIELDS }],
        });

        return { dataInfo, data: data.map((group) => this.format(group, user)) };
    }

    async get(groupId: string, user: UserDoc) {
        return await this.findFormatted(groupId, user);
    }

    // one atomic update: it only matches while the student is not inside and the group still has a place
    async join(groupId: string, user: UserDoc) {
        const updated = await this.groupRepo.findOneAndUpdate(
            {
                _id: groupId,
                members: { $ne: user._id },
                requests: { $ne: user._id },
                $expr: {
                    $and: [
                        { $lt: [{ $size: "$members" }, "$maxMembers"] },
                        { $lt: [{ $size: "$requests" }, MAX_PENDING_REQUESTS] },
                    ],
                },
            },
            { $addToSet: { requests: user._id } }
        );

        if (!updated) {
            const group = await this.groupRepo.findById(groupId);
            if (!group) throw new NotFoundException("Group not found");
            if (group.members.some((member) => member.equals(user._id))) throw new ConflictException("you are already a member");
            if (group.requests.some((request) => request.equals(user._id))) throw new ConflictException("you already asked to join this group");
            throw new ConflictException("this group is full or cannot take more requests");
        }

        await notificationService.notify({
            userId: updated.creatorId,
            type: NotificationTypeEnum.roommate,
            title: "New join request",
            body: `${user.fullName} wants to join ${updated.name}.`,
            data: { groupId: updated._id.toString() },
        });

        return await this.findFormatted(groupId, user);
    }

    // the creator accepts: the request leaves the queue and the student becomes a member in the same update
    async accept(groupId: string, studentId: string, creator: UserDoc) {
        const updated = await this.groupRepo.findOneAndUpdate(
            {
                _id: groupId,
                creatorId: creator._id,
                requests: studentId,
                $expr: { $lt: [{ $size: "$members" }, "$maxMembers"] },
            },
            { $pull: { requests: studentId }, $addToSet: { members: studentId } }
        );

        if (!updated) {
            const group = await this.groupRepo.findOne({ _id: groupId, creatorId: creator._id });
            if (!group) throw new NotFoundException("Group not found");
            if (!group.requests.some((request) => request.equals(studentId))) throw new NotFoundException("Join request not found");
            throw new ConflictException("the group is full");
        }

        await notificationService.notify({
            userId: studentId,
            type: NotificationTypeEnum.roommate,
            title: "Request accepted",
            body: `You are now a member of ${updated.name}.`,
            data: { groupId: updated._id.toString() },
        });

        return await this.findFormatted(groupId, creator);
    }

    async decline(groupId: string, studentId: string, creator: UserDoc) {
        const updated = await this.groupRepo.findOneAndUpdate(
            { _id: groupId, creatorId: creator._id, requests: studentId },
            { $pull: { requests: studentId } }
        );
        if (!updated) {
            throw new NotFoundException("Join request not found");
        }

        await notificationService.notify({
            userId: studentId,
            type: NotificationTypeEnum.roommate,
            title: "Request declined",
            body: `Your request to join ${updated.name} was declined.`,
            data: { groupId: updated._id.toString() },
        });

        return await this.findFormatted(groupId, creator);
    }

    // a member leaves, or a student cancels his own request
    async leave(groupId: string, user: UserDoc) {
        const group = await this.groupRepo.findById(groupId);
        if (!group) {
            throw new NotFoundException("Group not found");
        }
        if (group.creatorId.equals(user._id)) {
            throw new ForbiddenException("the creator cannot leave, delete the group instead");
        }

        await this.groupRepo.updateOne({
            filter: { _id: group._id },
            update: { $pull: { members: user._id, requests: user._id } },
        });
        return await this.findFormatted(groupId, user);
    }

    async remove(groupId: string, user: UserDoc) {
        const group = await this.groupRepo.findOneAndDelete({ _id: groupId, creatorId: user._id });
        if (!group) {
            throw new NotFoundException("Group not found");
        }
        return { _id: group._id };
    }
}

export default new CommunityService();
