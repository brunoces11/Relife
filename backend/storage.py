"""Uma conexão Relate em uma thread proprietária por processo."""

import asyncio
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import relate
from backend.maintenance_lock import MaintenanceLock


class Storage:
    def __init__(self, path: Path):
        self._path = path
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="relife-storage")
        self._connection = None
        self._maintenance_lock = MaintenanceLock(path)

    def _open(self):
        mode = os.environ.get("RELATE_DURABILITY_MODE", "full")
        if mode != "full":
            raise RuntimeError("O armazenamento exige RELATE_DURABILITY_MODE=full")
        os.environ["RELATE_DURABILITY_MODE"] = "full"
        self._connection = relate.connect(str(self._path))
        self._connection.execute("RETURN 1 AS ready").single()

    def _close(self):
        if self._connection is not None:
            self._connection.close()
            self._connection = None

    async def start(self):
        try:
            self._maintenance_lock.acquire()
            await asyncio.wrap_future(self._executor.submit(self._open))
        except Exception:
            await asyncio.wrap_future(self._executor.submit(self._close))
            self._executor.shutdown(wait=True)
            self._maintenance_lock.release()
            raise RuntimeError("Não foi possível iniciar o armazenamento") from None

    async def run(self, operation):
        """Executa uma operação completa, inclusive transações, na thread proprietária."""
        return await asyncio.wrap_future(self._executor.submit(operation, self._connection))

    async def ready(self):
        return await self.run(lambda conn: conn.execute("RETURN 1 AS ready").single()["ready"] == 1)

    async def close(self):
        try:
            await asyncio.wrap_future(self._executor.submit(self._close))
        finally:
            self._executor.shutdown(wait=True)
            self._maintenance_lock.release()
