// accepts 01012345678 / 1012345678 / +201012345678 and returns +201012345678
const EGYPT_PHONE_REGEX = /^(?:\+?20|0)?(1[0125]\d{8})$/;

export const isEgyptPhone = (value: string): boolean => {
    return EGYPT_PHONE_REGEX.test(value.replace(/[\s-]/g, ""));
};

export const normalizePhone = (value: string): string => {
    const match = EGYPT_PHONE_REGEX.exec(value.replace(/[\s-]/g, ""));
    return match ? `+20${match[1]}` : value;
};
