import { bootstrap } from "./app.bootstrap";

bootstrap().catch((error) => {
    console.error("failed to start the server", error);
    process.exit(1);
});
