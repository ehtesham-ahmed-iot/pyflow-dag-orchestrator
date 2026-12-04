from collections import deque
import json
import threading
from typing import Optional
import redis


class MemoryTaskQueue:
    """In-memory queue with the same interface as RedisTaskQueue for unit tests."""

    def __init__(self):
        self._items: deque[str] = deque()
        self._claimed: set[tuple[str, str]] = set()
        self._lock = threading.Lock()

    def claim_task(self, dag_run_id: str, task_id: str) -> bool:
        with self._lock:
            key = (dag_run_id, task_id)
            if key in self._claimed:
                return False
            self._claimed.add(key)
            return True

    def push(self, payload: dict) -> None:
        with self._lock:
            self._items.append(json.dumps(payload))

    def pop(self, timeout: int = 0) -> Optional[dict]:
        with self._lock:
            if not self._items:
                return None
            return json.loads(self._items.popleft())

    def length(self) -> int:
        with self._lock:
            return len(self._items)


class RedisTaskQueue:
    def __init__(self, redis_url: str, queue_name: str = "pyflow:tasks"):
        self.client = redis.Redis.from_url(redis_url, decode_responses=True)
        self.queue_name = queue_name

    def claim_task(self, dag_run_id: str, task_id: str) -> bool:
        # SADD returns 1 only the first time a task is claimed for this run
        key = f"pyflow:dispatched:{dag_run_id}"
        added = self.client.sadd(key, task_id)
        self.client.expire(key, 86400)
        return added == 1

    def push(self, payload: dict) -> None:
        self.client.rpush(self.queue_name, json.dumps(payload))

    def pop(self, timeout: int = 1) -> Optional[dict]:
        if timeout <= 0:
            raw = self.client.lpop(self.queue_name)
            return json.loads(raw) if raw else None

        item = self.client.blpop(self.queue_name, timeout=timeout)
        if not item:
            return None
        _, raw = item
        return json.loads(raw)

    def length(self) -> int:
        return int(self.client.llen(self.queue_name))
