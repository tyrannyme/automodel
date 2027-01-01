"""One persistent connection to an isolated test engine."""
import json
from pathlib import Path
import socket
import subprocess
import sys
import time

exe = Path(sys.argv[1]).resolve()


class Window:
    def __init__(self, root):
        self.root = Path(root)
        record = self.root / "engine.json"
        previous = json.loads(record.read_bytes())["token"] if record.exists() else None
        self.engine = subprocess.Popen([exe, "engine", "--child", "--library", root], stdout=subprocess.DEVNULL)
        # A killed engine can leave its discovery record behind.
        for _ in range(500):
            try:
                at = json.loads(record.read_bytes())
                if at["token"] != previous:
                    break
            except FileNotFoundError:
                pass
            if self.engine.poll() is not None:
                raise AssertionError("Engine exited before publishing its port")
            time.sleep(.02)
        else:
            self.engine.kill()
            self.engine.wait()
            raise AssertionError("Engine did not publish its port")
        self.token = at["token"]
        self.line = socket.create_connection(("127.0.0.1", at["port"])).makefile("rw", encoding="utf-8")

    def ask(self, op, owner="shell", **values):
        self.line.write(json.dumps(dict(token=self.token, name=op, input=values, owner=owner)) + "\n")
        self.line.flush()
        answer = json.loads(self.line.readline())
        return answer

    def ok(self, op, **values):
        answer = self.ask(op, **values)
        assert "error" not in answer, (op, answer)
        return answer

    def error(self, op, **values):
        return self.ask(op, **values)["error"]["code"]
