"""Exercita systemd e Docker apenas em uma VM GitHub Actions recém-criada."""

import json
import os
from pathlib import Path
import subprocess
import time


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def command(*args):
    return subprocess.check_output(args, text=True).strip()


def ready():
    for _ in range(60):
        result = subprocess.run(["docker", "exec", "relife-app-1", "python", "-c",
                                 'import urllib.request;urllib.request.urlopen("http://127.0.0.1:8000/ready",timeout=2)'],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if result.returncode == 0:
            return
        time.sleep(1)
    raise AssertionError("Aplicação não ficou pronta sob systemd")


def main():
    assert os.environ.get("GITHUB_ACTIONS") == "true"
    source = Path(os.environ["GITHUB_WORKSPACE"]) / "source"
    assert not Path("/compose").exists()
    assert not Path("/etc/systemd/system/relife.service").exists()
    assert not Path("/etc/systemd/system/relife-volume.service").exists()
    assert subprocess.run(["docker", "network", "inspect", "traknet"], stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL).returncode != 0
    run("sudo", "mkdir", "-p", "/compose/volume")
    run("sudo", "ln", "-s", str(source), "/compose/relife")
    run("sudo", "cp", str(source / "deploy/compose.traefik.yaml"), "/compose/relife.yml")
    # 2 GiB é apenas a hipótese deste teste, sem definir o tamanho da VPS.
    run("sudo", "python3", "/compose/relife/deploy/provision_volume.py", str(2 * 1024**3), os.environ["GITHUB_SHA"])
    image = Path("/compose/volume/relife/data.ext4")
    assert image.stat().st_size == 2 * 1024**3 and image.stat().st_blocks * 512 >= image.stat().st_size
    run("docker", "tag", "relife-linux-check", "relife-app:" + os.environ["GITHUB_SHA"])
    run("docker", "network", "create", "traknet", stdout=subprocess.DEVNULL)
    for filename in ("relife-volume.service", "relife.service"):
        run("sudo", "cp", str(source / "deploy" / filename), "/etc/systemd/system/" + filename)
    run("sudo", "systemctl", "daemon-reload")
    run("sudo", "systemd-analyze", "verify", "/etc/systemd/system/relife-volume.service", "/etc/systemd/system/relife.service")
    run("sudo", "systemctl", "enable", "relife-volume.service", "relife.service")
    run("sudo", "systemctl", "start", "relife.service")
    ready()
    script = '''
import json, urllib.request
base="http://127.0.0.1:8000"
def post(path,data,headers):
 return json.load(urllib.request.urlopen(urllib.request.Request(base+path,data=data,headers=headers),timeout=10))
op=post("/api/operators",json.dumps({"declared_name":"Teste ficticio"}).encode(),{"Content-Type":"application/json"})
payload=json.dumps({"operator_id":op["id"],"person":{"name":"ANA","age":{"informed":10}},"record":{"content":"Ficticio"}})
boundary="SyntheticSystemdBoundary"
body=("--"+boundary+"\\r\\nContent-Disposition: form-data; name=\\"payload\\"\\r\\n\\r\\n"+payload+"\\r\\n--"+boundary+"--\\r\\n").encode()
print(post("/api/submissions",body,{"Content-Type":"multipart/form-data; boundary="+boundary,"Idempotency-Key":"systemd-test-key-0001"})["person_id"])
'''
    person_id = command("docker", "exec", "relife-app-1", "python", "-c", script)
    assert len(person_id) == 36
    print("Imagem após uso: lógico=", image.stat().st_size, "alocado=", image.stat().st_blocks * 512, flush=True)
    run("docker", "kill", "relife-app-1", stdout=subprocess.DEVNULL)
    ready()
    probe = f'import urllib.request;urllib.request.urlopen("http://127.0.0.1:8000/api/people/{person_id}",timeout=5)'
    run("docker", "exec", "relife-app-1", "python", "-c", probe)
    run("sudo", "systemctl", "reset-failed", "relife.service")
    run("sudo", "systemctl", "restart", "docker", timeout=120)
    ready()
    run("docker", "exec", "relife-app-1", "python", "-c", probe)
    run("sudo", "systemctl", "stop", "relife.service")
    run("sudo", "systemctl", "reset-failed", "relife.service")
    run("sudo", "umount", "/compose/volume/relife/data")
    result = subprocess.run(["sudo", "systemctl", "start", "relife.service"], capture_output=True, text=True, timeout=30)
    assert result.returncode != 0, "systemd iniciou a aplicação sem a montagem"
    status = command("docker", "inspect", "-f", "{{.State.Running}}", "relife-app-1")
    assert status == "false"
    run("sudo", "systemctl", "restart", "relife-volume.service")
    run("sudo", "systemctl", "reset-failed", "relife.service")
    run("sudo", "systemctl", "start", "relife.service")
    ready()
    run("docker", "exec", "relife-app-1", "python", "-c", probe)
    # Exercita a ordem de boot sem reiniciar a VM que hospeda o runner.
    run("sudo", "systemctl", "stop", "relife.service")
    run("sudo", "systemctl", "stop", "docker.service")
    run("sudo", "systemctl", "stop", "relife-volume.service")
    run("sudo", "umount", "/compose/volume/relife/data")
    assert subprocess.run(["mountpoint", "-q", "/compose/volume/relife/data"]).returncode != 0
    run("sudo", "systemctl", "reset-failed", "relife.service")
    run("sudo", "systemctl", "start", "docker.service", timeout=120)
    ready()
    run("docker", "exec", "relife-app-1", "python", "-c", probe)
    print("systemd, montagem, reinício de container e Docker, ordem de boot simulada e recusa de montagem ausente verificados.", flush=True)


if __name__ == "__main__":
    try:
        main()
    except BaseException:
        for name in ("relife-volume.service", "relife.service", "docker.service"):
            subprocess.run(["sudo", "systemctl", "status", "--no-pager", "--full", name], check=False)
        subprocess.run(["sudo", "journalctl", "--no-pager", "-n", "100", "-u", "relife-volume.service", "-u", "relife.service"], check=False)
        subprocess.run(["docker", "logs", "relife-app-1"], check=False)
        raise
