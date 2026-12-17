#!/usr/bin/env python3
"""One-time Nard Bazaar OAuth setup. Run in a private interactive terminal."""
import getpass
import json
import sys
import urllib.parse
import urllib.request
import urllib.error
import warnings

PROJECT = "bqgrtkziqvxxakeazoee"
REDIRECT = "http://127.0.0.1:8765/callback"
BAZAAR = "https://pardakht.cafebazaar.ir/devapi/v2/auth/token/"
SECRETS = f"https://api.supabase.com/v1/projects/{PROJECT}/secrets"

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

opener = urllib.request.build_opener(NoRedirect())
warnings.simplefilter("error", getpass.GetPassWarning)

def hidden(prompt):
    value = getpass.getpass(prompt).strip()
    if not value:
        raise ValueError("Empty input")
    return value

def post(url, data, headers):
    request = urllib.request.Request(url, data=data, headers=headers, method="POST")
    with opener.open(request, timeout=30) as response:
        return response.read()

def main():
    if not sys.stdin.isatty():
        raise ValueError("Use a private interactive terminal")
    print("Target: kingsfall-nard only. Payment will remain disabled.")
    pat = hidden("Supabase scoped access token: ")
    client_id = input("Bazaar Client ID: ").strip()
    if not client_id:
        raise ValueError("Client ID required")
    secret = hidden("Bazaar Client Secret: ")
    callback = hidden("Full callback URL (or code): ")
    if "://" in callback:
        parsed = urllib.parse.urlsplit(callback)
        if (parsed.scheme, parsed.netloc, parsed.path) != ("http", "127.0.0.1:8765", "/callback"):
            raise ValueError("Unexpected callback URL")
        codes = urllib.parse.parse_qs(parsed.query).get("code", [])
        if len(codes) != 1:
            raise ValueError("Callback must contain exactly one code")
        code = codes[0]
    else:
        code = callback
    if input("Store credentials in Nard Supabase with billing disabled? Type YES: ") != "YES":
        print("Canceled.")
        return
    form = urllib.parse.urlencode(dict(grant_type="authorization_code",
        client_id=client_id, client_secret=secret, code=code, redirect_uri=REDIRECT)).encode()
    try:
        result = json.loads(post(BAZAAR, form, {"Content-Type": "application/x-www-form-urlencoded"}))
    except urllib.error.HTTPError as error:
        print(f"Bazaar rejected exchange (HTTP {error.code}). Obtain a fresh code if expired.")
        return
    refresh = result.get("refresh_token")
    if not isinstance(refresh, str) or not refresh or not result.get("access_token"):
        raise ValueError("Bazaar did not return both tokens")
    print("Bazaar authorization exchanged successfully.")
    values = {"NARD_BAZAAR_CLIENT_ID": client_id,
        "NARD_BAZAAR_CLIENT_SECRET": secret, "NARD_BAZAAR_REFRESH_TOKEN": refresh,
        "NARD_BAZAAR_ENABLED": "false"}
    data = json.dumps([{"name": k, "value": v} for k, v in values.items()]).encode()
    while True:
        try:
            post(SECRETS, data, {"Authorization": "Bearer " + pat, "Content-Type": "application/json"})
            print("Credentials saved successfully. Billing remains disabled pending tests.")
            return
        except urllib.error.HTTPError as error:
            print(f"Supabase rejected storage (HTTP {error.code}). No secret values printed.")
        except (urllib.error.URLError, TimeoutError):
            print("Supabase connection failed; check the network.")
        if input("Retry storage with a new access token? Type YES: ") != "YES":
            print("Stopped. A new Bazaar authorization code may be required.")
            return
        pat = hidden("Supabase scoped access token: ")

if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, getpass.GetPassWarning, KeyboardInterrupt):
        print("Setup stopped. Check input, terminal and connection; no secret values printed.")
        sys.exit(1)
