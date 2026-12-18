"""Absolute Windows and stdio entry point, independent of working directory."""

import sys

if __name__ == "__main__":
    if sys.argv[1:] == ["mcp"]:
        from exile.mcp_server import mcp

        mcp.run()
    else:
        from exile.__main__ import main

        main()
