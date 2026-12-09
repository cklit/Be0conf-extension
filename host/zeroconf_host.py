#!/usr/bin/python3
"""Native messaging host: browses mDNS/DNS-SD for _http._tcp services.

macOS and Linux (Windows uses zeroconf_host.ps1). Nothing needs installing:
on macOS discovery uses the built-in dns-sd tool; on Linux (no dns-sd) the
helper sends the mDNS queries itself (browse_mdns).

Protocol (Chrome native messaging): each message is a 4-byte native-endian
length followed by UTF-8 JSON, on stdin/stdout.

Request:  {"cmd": "browse", "type": "_http._tcp", "seconds": 3,
           "alsoTypes": ["_bangolufsen._tcp", "_beoremote._tcp"]}   (optional)
Response: {"ok": true, "alsoTypes": [...],
           "services": [{name, host, port, ip, path, txt, also, alsoTxt}, ...]}
          where "also" lists the alsoTypes the service's host advertises too,
          and "alsoTxt" maps each of those to its TXT record (e.g. Mozart's
          friendly name is alsoTxt["_bangolufsen._tcp"]["fn"]).

Request:  {"cmd": "reboot", "ip": "10.0.0.5", "platform": "mozart" | "ase"}
Response: {"ok": true, "status": 200}   or {"ok": false, "error": "..."}

Request:  {"cmd": "tvmenu", "ip": "10.0.0.5"}   (ASE TV: turn it on if it's in standby)
Response: {"ok": true, "powerState": "on" | "standby" | ... | null, "sent": true | false}
          or {"ok": false, "error": "..."}; "sent" says whether the menu command went out
"""
import ipaddress
import json
import os
import random
import re
import select
import socket
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, wait

DNS_SD = "/usr/bin/dns-sd"
SERVICE_TYPE_RE = re.compile(r"_[A-Za-z0-9-]+\._(tcp|udp)")


def unescape(s):
    """dns-sd escapes non-printables as \\DDD (decimal) and specials as \\X."""
    return re.sub(r"\\(\d{3}|.)",
                  lambda m: chr(int(m.group(1))) if m.group(1).isdigit() else m.group(1),
                  s)


def split_name(full, svc_type):
    """'Living\\032Room._http._tcp' -> 'Living Room'."""
    suffix = "." + svc_type
    if full.endswith(suffix):
        full = full[: -len(suffix)]
    return unescape(full)


def browse(svc_type, seconds, also_types=()):
    """Browse svc_type; also browse also_types and tag each service with the
    ones its host advertises (e.g. "_bangolufsen._tcp" marks a Mozart product)."""
    types = [svc_type] + [t for t in also_types if t != svc_type]
    use_dns_sd = os.path.exists(DNS_SD) and os.environ.get("BE0CONF_MDNS") != "1"   # env: tests only
    found = (browse_dns_sd if use_dns_sd else browse_mdns)(types, seconds)
    raw = found.get(svc_type, [])
    # host -> TXT record of that host's instance, per extra type
    also_txt = {t: {x["host"].lower(): x["txt"] for x in found.get(t, [])} for t in also_types}
    for s in raw:
        h = s["host"].lower()
        s["also"] = [t for t in also_types if h in also_txt[t]]
        s["alsoTxt"] = {t: also_txt[t][h] for t in s["also"]}
        path = s["txt"].get("path", "/") or "/"
        s["path"] = path if path.startswith("/") else "/" + path
    # Only plain .local names are ever resolved: those go over mDNS on the LAN.
    # Any other name would be a unicast DNS query leaving the network.
    raw = [s for s in raw if LOCAL_HOST_RE.fullmatch(s["host"])]
    if use_dns_sd:
        # macOS sends .local lookups only to mDNS. On Linux, without nss-mdns
        # they could reach the unicast DNS server, so there we rely on the A
        # records browse_mdns asked for itself.
        resolve_ips([s for s in raw if not s.get("ip")])
    result = [s for s in raw if is_safe(s)]
    result.sort(key=lambda s: s["name"].lower())
    return result


def browse_dns_sd(types, seconds):
    """Returns {type: [raw service, ...]}; all types are browsed in parallel."""
    procs = {t: subprocess.Popen([DNS_SD, "-Z", t, "local."],
                                 stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
             for t in types}
    time.sleep(seconds)
    for proc in procs.values():
        proc.terminate()
    return {t: parse_zone(proc.communicate(timeout=2)[0], t) for t, proc in procs.items()}


def parse_zone(out, svc_type):
    """Parses `dns-sd -Z` zone-file output into raw services."""
    services = {}
    for line in out.splitlines():
        parts = line.split(None, 2)
        if len(parts) < 3:
            continue
        key, rtype, rest = parts
        if rtype == "SRV":
            f = rest.split()
            if len(f) < 4:
                continue
            svc = services.setdefault(key, {"txt": {}})
            svc["name"] = split_name(key, svc_type)
            svc["port"] = int(f[2])
            svc["host"] = unescape(f[3]).rstrip(".")
        elif rtype == "TXT":
            svc = services.setdefault(key, {"txt": {}})
            for item in re.findall(r'"((?:[^"\\]|\\.)*)"', rest):
                item = unescape(item)
                if not item:
                    continue
                k, _, v = item.partition("=")
                svc["txt"][k] = v

    return [s for s in services.values() if "host" in s]


# ---------------------------------------------------------------- Linux: own mDNS
# mDNS "legacy unicast" (RFC 6762 section 6.7), as in zeroconf_host.ps1: a query
# sent to 224.0.0.251:5353 from an ordinary port is answered by unicast straight
# back to that port, usually with the SRV/TXT/A records included. That way we
# never need port 5353, which Avahi may already hold.

MDNS_ADDR = ("224.0.0.251", 5353)
PTR, SRV, TXT, A = 12, 33, 16, 1


def dns_key(labels):
    return ".".join(labels).lower()


def read_name(b, p):
    """Reads a (possibly compressed) DNS name: returns (labels, position after it)."""
    labels, end, hops = [], -1, 0
    while True:
        if p >= len(b):
            raise ValueError("truncated name")
        n = b[p]
        if n == 0:
            return labels, (end if end >= 0 else p + 1)
        if n & 0xC0 == 0xC0:
            hops += 1
            if p + 1 >= len(b) or hops > 32:
                raise ValueError("bad name pointer")
            if end < 0:
                end = p + 2
            p = ((n & 0x3F) << 8) | b[p + 1]
            continue
        if p + 1 + n > len(b):
            raise ValueError("truncated label")
        labels.append(b[p + 1:p + 1 + n].decode("utf-8", "replace"))
        p += 1 + n


def build_query(questions):
    """questions: [(labels, qtype)], class IN."""
    out = struct.pack(">6H", random.randint(1, 65534), 0, len(questions), 0, 0, 0)
    for labels, qtype in questions:
        for label in labels:
            raw = label.encode("utf-8")
            out += bytes([len(raw)]) + raw
        out += b"\0" + struct.pack(">2H", qtype, 1)
    return out


def read_response(b, acc):
    """Adds the PTR/SRV/TXT/A records of one response to acc."""
    if len(b) < 12 or not struct.unpack_from(">H", b, 2)[0] & 0x8000:
        return   # too short, or a query rather than a response
    qd, an, ns, ar = struct.unpack_from(">4H", b, 4)
    p = 12
    for _ in range(qd):
        p = read_name(b, p)[1] + 4
    for _ in range(an + ns + ar):
        labels, p = read_name(b, p)
        owner = dns_key(labels)
        if p + 10 > len(b):
            return
        rtype, _, ttl, rdlen = struct.unpack_from(">HHIH", b, p)
        rd = p + 10
        p = rd + rdlen
        if p > len(b):
            return
        if ttl == 0:
            continue   # "goodbye": the service is going away
        if rtype == PTR and owner in acc["ptr"]:
            inst = read_name(b, rd)[0]
            acc["ptr"][owner][dns_key(inst)] = inst
        elif rtype == SRV:
            acc["srv"][owner] = (read_name(b, rd + 6)[0], struct.unpack_from(">H", b, rd + 4)[0])
        elif rtype == TXT:
            items, q = [], rd
            while q < rd + rdlen:
                n = b[q]
                if n and q + 1 + n <= rd + rdlen:
                    items.append(b[q + 1:q + 1 + n].decode("utf-8", "replace"))
                q += 1 + n
            acc["txt"][owner] = items
        elif rtype == A and rdlen == 4:
            ips = acc["a"].setdefault(owner, [])
            ip = socket.inet_ntoa(b[rd:rd + 4])
            if ip not in ips:
                ips.append(ip)


def interface_addresses():
    """IPv4 address of every interface that is up and can multicast (Linux);
    [None] (= the default interface) elsewhere or if that fails."""
    addrs = []
    if sys.platform.startswith("linux"):
        import fcntl
        probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            for _, name in socket.if_nameindex():
                req = struct.pack("256s", name.encode()[:15])
                try:
                    flags = struct.unpack_from("H", fcntl.ioctl(probe, 0x8913, req), 16)[0]   # SIOCGIFFLAGS
                    if not flags & 0x1 or flags & 0x8 or not flags & 0x1000:   # up, not loopback, multicast
                        continue
                    addrs.append(socket.inet_ntoa(fcntl.ioctl(probe, 0x8915, req)[20:24]))   # SIOCGIFADDR
                except OSError:
                    continue   # e.g. an interface without an IPv4 address
        finally:
            probe.close()
    return addrs or [None]


def open_sockets():
    """One UDP socket per interface, so the query goes out on every network."""
    socks = []
    for addr in interface_addresses():
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.bind((addr or "0.0.0.0", 0))
            if addr:
                s.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_IF, socket.inet_aton(addr))
            s.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 255)
            socks.append(s)
        except OSError:
            s.close()
    if not socks:
        raise RuntimeError("no network connection found")
    # Some small devices answer to the multicast group even when asked from an
    # ordinary port. Listen there too, sharing port 5353 with Avahi/mDNSResponder;
    # if the system doesn't allow that, the direct answers above still work.
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        if hasattr(socket, "SO_REUSEPORT"):
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
        s.bind(("", MDNS_ADDR[1]))
        for addr in interface_addresses():
            try:
                s.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP,
                             socket.inet_aton(MDNS_ADDR[0]) + socket.inet_aton(addr or "0.0.0.0"))
            except OSError:
                pass
        socks.append(s)   # receive only: queries still go out from the sockets above
    except OSError:
        s.close()
    return socks


def send_query(socks, query):
    for s in socks:
        if s.getsockname()[1] == MDNS_ADDR[1]:
            continue   # the shared 5353 listener only receives
        try:
            s.sendto(query, MDNS_ADDR)
        except OSError:
            pass


def receive_until(socks, acc, until, done=None):
    while True:
        left = until - time.monotonic()
        if left <= 0 or (done and done()):
            return
        ready = select.select(socks, [], [], min(left, 0.05))[0]
        for s in ready:
            try:
                read_response(s.recv(9000), acc)
            except (OSError, ValueError, struct.error, IndexError):
                pass   # malformed packet: ignore it


def browse_mdns(types, seconds):
    """Same result as browse_dns_sd, plus "ip" from the A records."""
    type_keys = {t: dns_key(t.split(".") + ["local"]) for t in types}
    acc = {"ptr": {k: {} for k in type_keys.values()}, "srv": {}, "txt": {}, "a": {}}
    socks = open_sockets()
    try:
        # Small Wi-Fi devices drop packets now and then: ask several times
        # during the window. One query per type (some small responders only
        # answer the first question of a multi-question query).
        start = time.monotonic()
        queries = [build_query([(t.split(".") + ["local"], PTR)]) for t in types]
        for f in (0, 0.15, 0.35, 0.6, 0.8):
            receive_until(socks, acc, start + f * seconds)
            for q in queries:
                send_query(socks, q)
        receive_until(socks, acc, start + seconds)

        # Most devices include SRV/TXT/A with their answer; ask for anything missing.
        def missing():
            out = []
            for insts in acc["ptr"].values():
                for k, labels in insts.items():
                    if k not in acc["srv"]:
                        out.append((labels, SRV))
                    if k not in acc["txt"]:
                        out.append((labels, TXT))
                    if k in acc["srv"] and dns_key(acc["srv"][k][0]) not in acc["a"]:
                        out.append((acc["srv"][k][0], A))
            return out
        for question in missing():
            send_query(socks, build_query([question]))
        receive_until(socks, acc, time.monotonic() + 1, lambda: not missing())
    finally:
        for s in socks:
            s.close()

    found = {}
    for t, tk in type_keys.items():
        out = found[t] = []
        for k, labels in acc["ptr"][tk].items():
            if k not in acc["srv"]:
                continue   # never told us host/port
            host_labels, port = acc["srv"][k]
            host = ".".join(host_labels)
            if host and "." not in host:
                host += ".local"   # bare name -> name.local
            txt = {}
            for item in acc["txt"].get(k, []):
                key, _, value = item.partition("=")
                if key:
                    txt[key] = value
            ips = acc["a"].get(dns_key(host_labels), [])
            local = [ip for ip in ips if ipaddress.ip_address(ip).is_private
                     or ipaddress.ip_address(ip).is_link_local]
            # only public addresses: keep one, so is_safe() drops the service
            out.append({"name": labels[0], "host": host, "port": port, "txt": txt,
                        "ip": (local or ips or [None])[0]})
    return found


LOCAL_HOST_RE = re.compile(r"[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*\.local", re.IGNORECASE)


def is_safe(s):
    """Only keep services that point at the local network.

    mDNS is unauthenticated: any device can advertise a SRV target such as
    'evil.com' or 'user@evil.com' under a friendly name. browse() already
    dropped everything but plain '.local' hostnames (before resolving them);
    here the resolved address must also be private/link-local.
    """
    if s.get("ip"):
        addr = ipaddress.ip_address(s["ip"])
        if not (addr.is_private or addr.is_link_local):
            return False
    return 0 < s["port"] < 65536


def resolve_ips(services, timeout=2.0):
    def lookup(host):
        try:
            infos = socket.getaddrinfo(host, None, socket.AF_INET, socket.SOCK_STREAM)
            return infos[0][4][0] if infos else None
        except OSError:
            return None

    pool = ThreadPoolExecutor(max_workers=16)
    futures = {pool.submit(lookup, s["host"]): s for s in services}
    wait(futures, timeout=timeout)
    for fut, s in futures.items():
        s["ip"] = fut.result() if fut.done() else None
    pool.shutdown(wait=False)


# Requests to B&O devices. URL and body are fixed here; the extension only
# chooses the request, the platform and the device's IP.
REBOOT = {
    "mozart": ("PUT", "http://{ip}/api/v1/state/reboot", None),
    "ase": ("PUT", "http://{ip}:8080/BeoDevice/powerManagement/standby",
            {"standby": {"powerState": "reboot"}}),
}
# ASE TV: read the power state; unless it is "on", open the menu, which turns the TV on,
# so its :8081 settings page isn't blank.
TV_POWER = ("GET", "http://{ip}:8080/BeoDevice/powerManagement/standby", None)
TV_MENU = ("POST", "http://{ip}:8080/BeoZone/Zone/Menu/Root", {"toBeReleased": False})


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None   # a redirect could point off the LAN: report it as an error instead


def device_request(ip, request, want_body=False):
    addr = ipaddress.ip_address(str(ip))
    if addr.version != 4 or not (addr.is_private or addr.is_link_local):
        raise ValueError("not a local IPv4 address: " + str(ip))
    method, url, body = request
    # No body at all (Mozart reboot): http.client then sends just "Content-Length: 0".
    req = urllib.request.Request(url.format(ip=addr), method=method,
                                 data=json.dumps(body).encode() if body is not None else None)
    if body is not None:
        req.add_header("Content-Type", "application/json")
    # Never via a proxy: a system proxy could route the request off the LAN.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect)
    try:
        with opener.open(req, timeout=5) as resp:
            return (resp.status, resp.read(65536)) if want_body else resp.status
    except urllib.error.HTTPError as e:
        raise RuntimeError("device answered HTTP %d" % e.code)
    except (urllib.error.URLError, OSError) as e:
        raise RuntimeError("no answer from device (%s)" % getattr(e, "reason", e))


def tv_on(ip):
    try:
        _, body = device_request(ip, TV_POWER, want_body=True)
    except RuntimeError:
        body = None   # no answer: try turning it on anyway (a bad IP still raises ValueError)
    try:
        state = json.loads(body)["standby"]["powerState"] if body else None
    except (ValueError, KeyError, TypeError):
        state = None   # unreadable answer: likewise
    if state == "on":
        return {"powerState": state, "sent": False}
    device_request(ip, TV_MENU)
    return {"powerState": state, "sent": True}


def reboot(ip, platform):
    if platform not in REBOOT:
        raise ValueError("unknown platform: " + str(platform))
    return device_request(ip, REBOOT[platform])


def read_message():
    raw = sys.stdin.buffer.read(4)
    if len(raw) < 4:
        return None
    (length,) = struct.unpack("=I", raw)
    return json.loads(sys.stdin.buffer.read(length).decode("utf-8"))


def send_message(obj):
    data = json.dumps(obj).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()


def main():
    while True:
        msg = read_message()
        if msg is None:
            return
        try:
            if msg.get("cmd") == "browse":
                svc_type = msg.get("type", "_http._tcp")
                seconds = min(max(float(msg.get("seconds", 3)), 0.5), 15)
                also = [str(t) for t in (msg.get("alsoTypes") or [])][:4]
                for t in [svc_type] + also:
                    if not SERVICE_TYPE_RE.fullmatch(t):
                        raise ValueError("bad service type: " + t)
                # "alsoTypes" in the reply tells the extension the tags are supported
                send_message({"ok": True, "services": browse(svc_type, seconds, also),
                              "alsoTypes": also})
            elif msg.get("cmd") == "reboot":
                send_message({"ok": True, "status": reboot(msg.get("ip"), msg.get("platform"))})
            elif msg.get("cmd") == "tvmenu":
                send_message(dict(ok=True, **tv_on(msg.get("ip"))))
            else:
                send_message({"ok": False, "error": "unknown cmd"})
        except Exception as e:  # report instead of dying silently
            send_message({"ok": False, "error": str(e)})


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--test":
        print(json.dumps(browse("_http._tcp", 3, ["_bangolufsen._tcp", "_beoremote._tcp"]),
                         indent=2, ensure_ascii=False))
    else:
        main()
