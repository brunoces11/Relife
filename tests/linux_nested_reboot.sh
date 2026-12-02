#!/usr/bin/env bash
# Executar exclusivamente em runner GitHub hospedado e descartável.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test -n "${RUNNER_TEMP:-}" && test -n "${GITHUB_SHA:-}"
work="$RUNNER_TEMP/relife-nested"
mkdir "$work"
cd "$work"
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends qemu-system-x86 cloud-image-utils
curl -fsSL --retry 3 -o ubuntu.img https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img
qemu-img resize ubuntu.img 12G
ssh-keygen -q -t ed25519 -N '' -f key
{
  printf '#cloud-config\nhostname: relife-reboot-test\nusers:\n  - default\n  - name: ubuntu\n    sudo: ALL=(ALL) NOPASSWD:ALL\n    shell: /bin/bash\n    ssh_authorized_keys:\n      - '
  cat key.pub
  printf 'ssh_pwauth: false\npackage_update: false\npackage_upgrade: false\n'
} > user-data
printf 'instance-id: relife-reboot-test\nlocal-hostname: relife-reboot-test\n' > meta-data
cloud-localds seed.img user-data meta-data
accel=tcg
if [ -r /dev/kvm ] && [ -w /dev/kvm ]; then accel=kvm; fi
echo "Acelerador da VM: $accel"
qemu-system-x86_64 -machine "accel=$accel" -cpu max -m 3072 -smp 2 -nographic \
  -drive file=ubuntu.img,format=qcow2,if=virtio -drive file=seed.img,format=raw,if=virtio \
  -netdev user,id=net0,hostfwd=tcp:127.0.0.1:22222-:22 -device virtio-net-pci,netdev=net0 \
  > vm.log 2>&1 &
vm_pid=$!
cleanup() {
  result=$?
  if [ "$result" -ne 0 ]; then tail -n 100 vm.log || true; fi
  kill "$vm_pid" 2>/dev/null || true
  wait "$vm_pid" 2>/dev/null || true
  exit "$result"
}
trap cleanup EXIT
ssh_options=(-i key -p 22222 -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o BatchMode=yes -o ConnectTimeout=3 -o LogLevel=ERROR)
guest() { ssh "${ssh_options[@]}" ubuntu@127.0.0.1 "$@"; }
for i in $(seq 1 180); do
  if guest true 2>/dev/null; then break; fi
  if [ "$i" = 180 ]; then echo 'VM não ficou acessível via SSH' >&2; exit 1; fi
  sleep 2
done
guest 'cloud-init status --wait; sudo apt-get update -qq; sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io docker-compose-v2; sudo systemctl enable --now docker'
git -C "$GITHUB_WORKSPACE/source" archive HEAD | gzip > source.tar.gz
docker save relife-linux-check | gzip > image.tar.gz
scp "${ssh_options[@]/-p/-P}" source.tar.gz image.tar.gz ubuntu@127.0.0.1:/tmp/
guest "sudo mkdir -p /compose/relife /compose/volume && sudo tar -xzf /tmp/source.tar.gz -C /compose/relife && sudo cp /compose/relife/deploy/compose.traefik.yaml /compose/relife.yml && sudo docker load -i /tmp/image.tar.gz && sudo docker tag relife-linux-check relife-app:$GITHUB_SHA && sudo docker network create traknet && sudo python3 /compose/relife/deploy/provision_volume.py 2147483648 $GITHUB_SHA && sudo cp /compose/relife/deploy/relife*.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemd-analyze verify /etc/systemd/system/relife-volume.service /etc/systemd/system/relife.service && sudo systemctl enable --now relife.service relife-volume.service"
for i in $(seq 1 120); do
  if guest 'sudo docker exec relife-app-1 python -c '\''import urllib.request; urllib.request.urlopen("http://127.0.0.1:8000/ready",timeout=2)'\''' 2>/dev/null; then break; fi
  if [ "$i" = 120 ]; then guest 'systemctl status --no-pager relife.service relife-volume.service' || true; exit 1; fi
  sleep 2
done
guest 'echo ficticio | sudo tee /compose/volume/relife/data/attachments/reboot-test >/dev/null; sync'
boot_before=$(guest 'cat /proc/sys/kernel/random/boot_id')
guest 'sudo systemctl reboot' || true
for i in $(seq 1 180); do
  boot_after=$(guest 'cat /proc/sys/kernel/random/boot_id' 2>/dev/null || true)
  if [ -n "$boot_after" ] && [ "$boot_after" != "$boot_before" ]; then break; fi
  if [ "$i" = 180 ]; then echo 'VM não voltou após reboot real' >&2; exit 1; fi
  sleep 2
done
for i in $(seq 1 120); do
  if guest 'sudo systemctl is-active --quiet relife-volume.service relife.service && sudo mountpoint -q /compose/volume/relife/data && test "$(sudo cat /compose/volume/relife/data/attachments/reboot-test)" = ficticio && sudo docker exec relife-app-1 python -c '\''import urllib.request; urllib.request.urlopen("http://127.0.0.1:8000/ready",timeout=2)'\''' 2>/dev/null; then
    echo 'Reboot real em VM descartável: boot ID mudou, volume remontado, dado preservado e aplicação pronta.'
    exit 0
  fi
  sleep 2
done
guest 'systemctl status --no-pager relife.service relife-volume.service; journalctl --no-pager -n 100 -u relife.service -u relife-volume.service' || true
exit 1
