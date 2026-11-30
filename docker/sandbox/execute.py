"""Bound output while draining both pipes. Each invocation runs in a new process group."""

import asyncio
import base64
import json
import os
import signal
import sys
import time

LIMIT = 1024 * 1024


async def capture(stream):
    result = bytearray()
    total = 0
    while chunk := await stream.read(65536):
        total += len(chunk)
        result.extend(chunk[: max(0, LIMIT - len(result))])
    return result.decode(errors="replace"), total > LIMIT


async def main():
    started = time.monotonic()
    proc = await asyncio.create_subprocess_exec(
        sys.executable,
        "-I",
        "-c",
        base64.b64decode(sys.argv[1]).decode(),
        cwd="/workspace",
        stdout=-1,
        stderr=-1,
        start_new_session=True,
    )
    stdout = asyncio.create_task(capture(proc.stdout))
    stderr = asyncio.create_task(capture(proc.stderr))
    expired = False
    try:
        await asyncio.wait_for(proc.wait(), timeout=120)
    except TimeoutError:
        expired = True
    finally:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    await proc.wait()
    out, err = await asyncio.gather(stdout, stderr)
    print(
        json.dumps(
            {
                "stdout": out[0],
                "stderr": err[0],
                "exit_code": 124 if expired else proc.returncode,
                "duration_ms": int((time.monotonic() - started) * 1000),
                "truncated": out[1] or err[1],
            }
        )
    )


asyncio.run(main())
