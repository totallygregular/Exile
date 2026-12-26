import argparse
import os
import tempfile
from pathlib import Path

import uvicorn


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "action",
        choices=[
            "serve",
            "demo",
            "backup",
            "restore",
            "status",
            "retry",
            "link",
            "view-login",
            "enable-simulations",
        ],
    )
    parser.add_argument("file", nargs="?", type=Path)
    parser.add_argument("--port", type=int, default=7321)
    args = parser.parse_args()
    if args.action == "demo":
        temp = tempfile.TemporaryDirectory()
        os.environ["EXILE_HOME"] = temp.name
        os.environ.pop("EXILE_URL", None)
    from . import store as s
    from . import sync

    if args.action == "enable-simulations":
        from .simulations import enable

        return enable(args.file)
    if args.action == "view-login":
        from .credentials import view_login

        return view_login()
    if args.action == "link":
        from .credentials import configure

        return configure()

    if args.action in ("backup", "restore"):
        if not args.file:
            parser.error("Provide a database filename")
        return getattr(s, args.action)(args.file)
    if args.action == "retry":
        sync.Watcher().check(True)
        if os.getenv("EXILE_URL"):
            sync.Cloud().sync()
    if args.action in ("status", "retry"):
        return print(s.status())
    from .web import app

    if args.action == "demo":
        from .fixtures import seed

        seed()
        app.state.demo = True
    uvicorn.run(
        app,
        host="127.0.0.1",
        port=args.port,
        proxy_headers=False,
        access_log=False,
        log_config=None
        if not __import__("sys").stderr
        else uvicorn.config.LOGGING_CONFIG,
    )


if __name__ == "__main__":
    main()
