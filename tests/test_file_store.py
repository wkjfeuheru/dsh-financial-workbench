import hashlib
from io import BytesIO

import pytest

from finance_multiagent.services.file_store import FileStore, PREVIEW_CHARS, preview_prefix


def test_write_stream_hashes_and_counts_chunks(tmp_path):
    payload = b"report-body" * 200_000
    store = FileStore()
    digest, size = store.write_stream(tmp_path, "file-id", BytesIO(payload))
    assert digest == hashlib.sha256(payload).hexdigest()
    assert size == len(payload)
    assert store.read(store.uri_for(tmp_path, "file-id")) == payload


def test_write_stream_removes_partial_file_on_overflow(tmp_path):
    store = FileStore()
    with pytest.raises(ValueError, match="payload_too_large"):
        store.write_stream(tmp_path, "too-large", BytesIO(b"123456"), max_bytes=5)
    assert not store.uri_for(tmp_path, "too-large").exists()


def test_preview_prefix_reads_only_prefix_and_rewinds():
    stream = BytesIO(b"a" * (PREVIEW_CHARS * 4 + 1))
    text, truncated = preview_prefix("text/plain", stream)
    assert truncated is True
    assert text == "a" * PREVIEW_CHARS
    assert stream.tell() == 0


def test_preview_prefix_skips_unpreviewable_without_consuming():
    stream = BytesIO(b"\x89PNG")
    assert preview_prefix("image/png", stream) is None
    assert stream.tell() == 0