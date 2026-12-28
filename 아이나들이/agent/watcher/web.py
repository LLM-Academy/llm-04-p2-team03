"""브라우저가 필요 없는 사이트를 이름을 밝히고 한 번씩 읽는다."""
import urllib.error
import urllib.request

USER_AGENT = "gwangju-kids-watch/0.1 (student project; every 30 min)"


class FetchError(Exception):
    """조회 실패. 주소에 API 키가 들어 있을 수 있어 주소와 원래 오류 글은 담지 않는다."""


def get(url, timeout=25):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        raise FetchError(f"응답 {e.code}") from None
    except (OSError, ValueError) as e:
        raise FetchError(type(e).__name__) from None
