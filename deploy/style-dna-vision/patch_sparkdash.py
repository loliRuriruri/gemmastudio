"""One-shot inserter for a copied Control Center tree.

Running this against the live sparkDash server directory restarts the
bind-mounted node --watch process. Do not point it at the operational tree.
The register call belongs after the auth middleware. The earlier launcher
anchor inserted it before `const app = express()` and took port 5555 down.
"""
from pathlib import Path
import sys

IMPORT_LINE = 'import { registerStyleDnaVisionRoutes } from "./styleDnaVision.js";\n'
IMPORT_ANCHOR = 'import "dotenv/config";\n'
AUTH_ANCHOR = "app.use(createAuthMiddleware());"
REGISTER_LINE = "registerStyleDnaVisionRoutes(app);"


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("usage: patch_sparkdash.py <copy-of-server/index.js>")
    path = Path(sys.argv[1])
    text = path.read_text(encoding="utf-8")
    if "const app = express()" not in text or AUTH_ANCHOR not in text:
        raise SystemExit("refusing: express app or auth middleware anchor missing")
    original = text
    if IMPORT_LINE not in text:
        if IMPORT_ANCHOR not in text:
            raise SystemExit("import anchor missing")
        text = text.replace(IMPORT_ANCHOR, IMPORT_ANCHOR + IMPORT_LINE, 1)
    if REGISTER_LINE not in text:
        text = text.replace(AUTH_ANCHOR, AUTH_ANCHOR + "\n" + REGISTER_LINE, 1)
    auth_at = text.find(AUTH_ANCHOR)
    register_at = text.find(REGISTER_LINE)
    app_at = text.find("const app = express()")
    if register_at < app_at or register_at < auth_at:
        raise SystemExit("refusing: register call is before the auth middleware")
    if text == original:
        print("UNCHANGED")
        return
    path.write_text(text, encoding="utf-8")
    print("PATCHED_COPY")


if __name__ == "__main__":
    main()
