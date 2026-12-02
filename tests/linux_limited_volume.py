"""Teste destrutivo apenas em filesystem e container sintéticos de runner efêmero."""

from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import subprocess
import time
import urllib.error
import urllib.request


ROOT = Path(os.environ["RUNNER_TEMP"]) / "relife-limited-test"
VOLUME = ROOT / "data"
IMAGE = ROOT / "volume.img"
MARKER = "0123456789abcdef0123456789abcdef"
BASE = "http://127.0.0.1:18001"
LIMIT = 128 * 1024 * 1024


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def request(path, method="GET", data=None, headers=None):
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=45) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.read()
    except urllib.error.URLError as error:
        # O servidor pode recusar o upload antes de o cliente terminar de enviar.
        # O resultado é desconhecido, nunca um sucesso; a mesma chave será repetida.
        if isinstance(error.reason, (BrokenPipeError, ConnectionResetError)):
            return 0, b""
        raise


def ready():
    for _ in range(40):
        try:
            if request("/ready")[0] == 200:
                return
        except OSError:
            pass
        time.sleep(0.5)
    raise AssertionError("Aplicação não ficou pronta")


def rejected_start():
    run("docker", "start", "relife-quota-test", stdout=subprocess.DEVNULL)
    result = subprocess.run(["docker", "wait", "relife-quota-test"], check=True, capture_output=True, text=True, timeout=30)
    assert int(result.stdout.strip()) != 0, "Aplicação iniciou sem montagem válida"
    logs = subprocess.check_output(["docker", "logs", "relife-quota-test"], stderr=subprocess.STDOUT, text=True)
    assert "Inicialização recusada" in logs


def submit(payload, image, key):
    boundary = "RelifeSyntheticBoundary0123456789"
    data = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"payload\"\r\n\r\n".encode()
            + json.dumps(payload).encode()
            + f"\r\n--{boundary}\r\nContent-Disposition: form-data; name=\"attachments\"; filename=\"test.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n".encode()
            + image + f"\r\n--{boundary}--\r\n".encode())
    return request("/api/submissions", "POST", data,
                   {"Content-Type": f"multipart/form-data; boundary={boundary}", "Idempotency-Key": key})


def main():
    ROOT.mkdir()
    VOLUME.mkdir()
    run("fallocate", "-l", str(LIMIT), str(IMAGE))
    run("sudo", "mkfs.ext4", "-q", "-F", str(IMAGE))
    run("docker", "create", "--name", "relife-quota-test", "--read-only", "--tmpfs", "/tmp:size=64m",
        "--memory=1g", "--cpus=2", "--pids-limit=128", "--cap-drop=ALL", "--security-opt=no-new-privileges",
        "--log-driver=json-file", "--log-opt=max-size=10m", "--log-opt=max-file=3",
        "-p", "127.0.0.1:18001:8000", "-e", f"RELIFE_VOLUME_ID={MARKER}",
        "-e", f"RELIFE_MAX_VOLUME_BYTES={LIMIT}", "-v", f"{VOLUME}:/data", "relife-linux-check",
        "python", "-m", "backend.limited_start", stdout=subprocess.DEVNULL)
    config = json.loads(subprocess.check_output(["docker", "inspect", "relife-quota-test"]))[0]["HostConfig"]["LogConfig"]
    assert config["Type"] == "json-file" and config["Config"]["max-size"] == "10m" and config["Config"]["max-file"] == "3"
    rejected_start()
    run("sudo", "mount", "-o", "loop", str(IMAGE), str(VOLUME))
    run("sudo", "install", "-d", "-o", "10001", "-g", "10001", str(VOLUME / "graph"), str(VOLUME / "attachments"), str(VOLUME / "backups"))
    run("sudo", "tee", str(VOLUME / ".relife-volume-id"), input=MARKER.encode(), stdout=subprocess.DEVNULL)
    run("docker", "start", "relife-quota-test", stdout=subprocess.DEVNULL)
    ready()
    for env, reason in (("RELIFE_VOLUME_ID=ffffffffffffffffffffffffffffffff", "Identificador do volume"),
                        ("RELIFE_MAX_VOLUME_BYTES=1", "Tamanho do volume"),
                        ("RELIFE_DATABASE_PATH=/tmp/other.rl", "caminhos de dados")):
        probe = subprocess.run(["docker", "exec", "-e", env, "relife-quota-test", "python", "-m", "backend.limited_start"],
                               capture_output=True, text=True, timeout=15)
        assert probe.returncode != 0 and reason in probe.stderr, probe.stderr
    status, output = request("/api/operators", "POST", json.dumps({"declared_name": "Teste fictício"}).encode(),
                             {"Content-Type": "application/json"})
    assert status == 201
    payload = {"operator_id": json.loads(output)["id"], "person": {"name": "ANA", "age": {"informed": 10}},
               "record": {"content": "Relato fictício"}}
    tiny = subprocess.check_output(["docker", "exec", "relife-quota-test", "python", "-c",
                                    'import sys;from PIL import Image;Image.new("RGB",(3,3),"red").save(sys.stdout.buffer,"JPEG")'])
    status, created = submit(payload, tiny, "volume-original-key-0001")
    assert status == 201
    person_id = json.loads(created)["person_id"]

    large = subprocess.check_output(["docker", "exec", "relife-quota-test", "python", "-c",
                                    'import os,sys;from PIL import Image;Image.frombytes("RGB",(2048,2048),os.urandom(2048*2048*3)).save(sys.stdout.buffer,"JPEG",quality=90)'])
    free = os.statvfs(VOLUME).f_bavail * os.statvfs(VOLUME).f_frsize
    assert len(large) > 2 * 1024 * 1024 and free > 12 * 1024 * 1024
    filler = VOLUME / "synthetic-filler"
    run("sudo", "fallocate", "-l", str(free - 2 * 1024 * 1024), str(filler))
    with ThreadPoolExecutor(max_workers=6) as pool:
        outcomes = list(pool.map(lambda i: submit(payload, large, f"volume-concurrent-key-{i:04d}"), range(6)))
    statuses = [status for status, _ in outcomes]
    assert any(status in (0, 503) for status in statuses) and all(status in (0, 201, 503) for status in statuses), statuses
    stats = os.statvfs(VOLUME)
    assert stats.f_blocks * stats.f_frsize <= LIMIT and IMAGE.stat().st_size == LIMIT
    print("Concurrent uploads at ENOSPC:", statuses, flush=True)
    free = stats.f_bavail * stats.f_frsize
    if free > 65536:
        run("sudo", "fallocate", "-l", str(filler.stat().st_size + free - 65536), str(filler))
    graph_status = None
    for _ in range(2000):
        graph_status, _ = request("/api/operators", "POST", json.dumps({"declared_name": "Teste fictício"}).encode(),
                                  {"Content-Type": "application/json"})
        if graph_status != 201:
            break
    assert graph_status == 503, f"Falha de gravação do grafo não observada: {graph_status}"
    print("Graph writes at ENOSPC:", graph_status, flush=True)

    # Apenas o preenchimento fictício desta VM efêmera é esvaziado para testar recuperação.
    run("sudo", "truncate", "-s", "0", str(filler))
    run("docker", "restart", "relife-quota-test", stdout=subprocess.DEVNULL)
    ready()
    for i in range(6):
        status, _ = submit(payload, large, f"volume-concurrent-key-{i:04d}")
        assert status == 201, status
    status, detail = request("/api/people/" + person_id)
    assert status == 200
    original = json.loads(detail)["attachments"][0]
    assert request("/api/attachments/" + original["id"])[1] == tiny

    run("docker", "stop", "relife-quota-test", stdout=subprocess.DEVNULL)
    run("sudo", "umount", str(VOLUME))
    assert not (VOLUME / "graph").exists()
    rejected_start()
    run("sudo", "mount", "-o", "loop", str(IMAGE), str(VOLUME))
    run("docker", "start", "relife-quota-test", stdout=subprocess.DEVNULL)
    ready()
    assert request("/api/people/" + person_id)[0] == 200
    assert request("/api/attachments/" + original["id"])[1] == tiny
    run("docker", "stop", "relife-quota-test", stdout=subprocess.DEVNULL)
    backup = VOLUME / "backups"
    for action in (("create", "/backups/snapshot"), ("restore", "/backups/snapshot", "/backups/restored")):
        run("docker", "run", "--name", "relife-backup-" + action[0], "--network=none",
            "-v", f"{VOLUME}:/data", "-v", f"{backup}:/backups", "relife-linux-check",
            "python", "-m", "backend.backup", *action)
    run("docker", "run", "-d", "--name", "relife-restored-test", "-p", "127.0.0.1:18002:8000",
        "-v", f"{backup / 'restored'}:/restored", "-e", "RELIFE_DATABASE_PATH=/restored/graph/relife.rl",
        "-e", "RELIFE_ATTACHMENTS_PATH=/restored/attachments", "relife-linux-check", stdout=subprocess.DEVNULL)
    global BASE
    BASE = "http://127.0.0.1:18002"
    ready()
    assert request("/api/people/" + person_id)[0] == 200
    assert request("/api/attachments/" + original["id"])[1] == tiny
    stats = os.statvfs(VOLUME)
    assert stats.f_blocks * stats.f_frsize <= LIMIT and IMAGE.stat().st_size == LIMIT
    run("docker", "stop", "relife-restored-test", stdout=subprocess.DEVNULL)
    print("Bounded ext4, ENOSPC recovery and absent-volume restart checks passed.", flush=True)


if __name__ == "__main__":
    try:
        main()
    except BaseException:
        subprocess.run(["docker", "logs", "relife-quota-test"], check=False)
        raise
