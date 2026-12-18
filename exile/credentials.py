"""Local Windows owner sign-in. Never log an Auth response."""

import os
import re
from getpass import getpass

import httpx
from dotenv import set_key

from . import store as s


def target(url, email):
    return f"Exile/{url}/{email.lower()}"


def password(url, email):
    if os.getenv("EXILE_PASSWORD"):
        return os.environ["EXILE_PASSWORD"]
    import win32cred

    value = win32cred.CredRead(target(url, email), win32cred.CRED_TYPE_GENERIC)
    return value["CredentialBlob"].decode("utf-16-le")


def remember(url, email, secret):
    import win32cred

    win32cred.CredWrite(
        {
            "Type": win32cred.CRED_TYPE_GENERIC,
            "TargetName": target(url, email),
            "UserName": email,
            "CredentialBlob": secret,
            "Persist": win32cred.CRED_PERSIST_LOCAL_MACHINE,
        },
        0,
    )


def view_login():
    """User-invoked Windows dialog. Never return a password via HTTP or MCP."""
    import tkinter as tk
    from tkinter import ttk

    url = os.environ.get("EXILE_URL")
    email = os.environ.get("EXILE_EMAIL")
    if not url or not email:
        raise ValueError("No linked Exile owner")
    root = tk.Tk()
    root.title("Exile · Private cloud login")
    frame = ttk.Frame(root, padding=22)
    frame.pack()
    ttk.Label(frame, text=email + "\n" + url).pack(anchor="w")
    field = ttk.Entry(frame, width=62, show="•")
    field.insert(0, password(url, email))
    field.configure(state="readonly")
    field.pack(pady=12)

    def reveal():
        field.configure(show="")
        root.after(20000, lambda: field.configure(show="•"))

    ttk.Button(frame, text="Reveal for 20 seconds", command=reveal).pack(anchor="w")
    root.after(90000, root.destroy)
    root.mainloop()


def configure():
    print("Sign in to the dedicated Exile project with its application owner login.")
    url = (
        (os.getenv("EXILE_URL") or input("Exile Supabase project URL > "))
        .strip()
        .rstrip("/")
    )
    key = (os.getenv("EXILE_KEY") or input("Publishable key > ")).strip()
    if not re.fullmatch(r"https://[a-z0-9]+\.supabase\.co", url) or not key.startswith(
        "sb_publishable_"
    ):
        raise ValueError("Check the project URL and publishable key.")
    email = (os.getenv("EXILE_EMAIL") or input("Exile owner email > ")).strip()
    secret = getpass("Application password > ")
    client = httpx.Client(base_url=url, headers={"apikey": key}, timeout=15)
    response = client.post(
        "/auth/v1/token?grant_type=password", json={"email": email, "password": secret}
    )
    if response.status_code != 200:
        raise ValueError("Owner sign-in failed")
    auth = response.json()
    owner = auth["user"]["id"]
    client.headers["Authorization"] = "Bearer " + auth["access_token"]
    if client.get("/rest/v1/exile_owner?select=user_id").raise_for_status().json() != [
        {"user_id": owner}
    ]:
        raise ValueError("Ask the project administrator to allow this Auth user first.")
    with s.connect() as db:
        identity = url + "/" + owner
        if s.setting(db, "identity", identity) != identity:
            raise ValueError("This database belongs to a different account")
    remember(url, email, secret)
    for k, v in {
        "URL": url,
        "KEY": key,
        "OWNER": owner,
        "EMAIL": email,
        "PASSWORD": "",
    }.items():
        set_key(s.HOME / ".env", "EXILE_" + k, v)
    print("Owner verified. Restart Exile to sync all local records.")
