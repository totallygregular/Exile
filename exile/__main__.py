import argparse
import errno
import os
import socket
import sys
import tempfile
from pathlib import Path

import uvicorn


def serve(app, port):
    # Acquire the listener before lifespan starts sync or writes watcher.pid.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        if os.name != "nt":
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            listener.bind(("127.0.0.1", port))
        except OSError as exc:
            if (
                exc.errno != errno.EADDRINUSE
                and getattr(exc, "winerror", None) != 10048
            ):
                raise
            raise SystemExit(
                f"Port {port} is already in use. No second companion was started. "
                f"Check http://127.0.0.1:{port}/ before restarting Exile."
            ) from None
        config = uvicorn.Config(
            app,
            host="127.0.0.1",
            port=port,
            proxy_headers=False,
            access_log=False,
            log_config=uvicorn.config.LOGGING_CONFIG if sys.stderr else None,
        )
        server = uvicorn.Server(config)
        if sys.stdout:
            print(f"Starting Exile on http://127.0.0.1:{port}/", flush=True)
        try:
            server.run(sockets=[listener])
        except KeyboardInterrupt:
            return
        if not server.started:
            raise SystemExit("Exile could not start.")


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
    parser.add_argument(
        "--worker",
        action="store_true",
        help="With enable-simulations, stay open to process jobs without starting a web server.",
    )
    args = parser.parse_args()
    if args.worker and args.action != "enable-simulations":
        parser.error("--worker is only available with enable-simulations")
    if args.action == "demo":
        temp = tempfile.TemporaryDirectory()
        os.environ["EXILE_HOME"] = temp.name
        os.environ.pop("EXILE_URL", None)
    from . import store as s
    from . import sync

    if args.action == "enable-simulations":
        from .simulations import enable, foreground

        enable(args.file)
        if args.worker:
            foreground()
        return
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
    serve(app, args.port)


if __name__ == "__main__":
    main()
