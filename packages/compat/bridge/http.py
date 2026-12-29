"""
``app.utils.http.RequestUtils`` compatibility shim backed by stdlib ``urllib``.
"""

from __future__ import annotations

import http.cookiejar
import json as _json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, Optional, Tuple, Union

from .context import get_context
from .errors import PluginError

__all__ = ["RequestUtils"]


class _Response:
    """Minimal ``requests.Response``-compatible wrapper over ``urllib`` output."""

    def __init__(self, status_code: int, content: bytes, headers: Dict[str, str], url: str) -> None:
        self.status_code = status_code
        self.content = content
        self.headers = headers
        self.url = url

    @property
    def ok(self) -> bool:
        return 200 <= self.status_code < 400

    @property
    def text(self) -> str:
        return self.content.decode("utf-8", errors="replace")

    def json(self) -> Any:
        return _json.loads(self.text)

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise PluginError(f"HTTP {self.status_code} for {self.url}")


class RequestUtils:
    """Stdlib-backed HTTP helper matching the legacy ``RequestUtils`` surface."""

    def __init__(
        self,
        ua: Optional[str] = None,
        cookies: Optional[Union[str, Dict[str, str]]] = None,
        session: Any = None,
        headers: Optional[Dict[str, str]] = None,
        proxies: Optional[Dict[str, str]] = None,
        timeout: Optional[float] = 15.0,
        referer: Optional[str] = None,
        accept_type: Optional[str] = None,
        **_extra: Any,
    ) -> None:
        self._headers: Dict[str, str] = dict(headers or {})
        if ua and "User-Agent" not in self._headers:
            self._headers["User-Agent"] = ua
        if referer and "Referer" not in self._headers:
            self._headers["Referer"] = referer
        if accept_type and "Accept" not in self._headers:
            self._headers["Accept"] = accept_type
        if isinstance(cookies, str) and cookies and "Cookie" not in self._headers:
            self._headers["Cookie"] = cookies
        elif isinstance(cookies, dict) and cookies and "Cookie" not in self._headers:
            self._headers["Cookie"] = "; ".join(f"{k}={v}" for k, v in cookies.items())
        self._proxies = dict(proxies) if proxies else None
        self._timeout = float(timeout) if timeout is not None else 15.0
        self._session = session
        self._cookie_jar = http.cookiejar.CookieJar()

    def _check_network(self) -> None:
        ctx = get_context()
        if ctx is not None and ctx.capabilities.get("network") is False:
            raise PluginError("network access is disabled by plugin capabilities")

    def request(
        self,
        method: str,
        url: str,
        *,
        params: Optional[Dict[str, Any]] = None,
        data: Any = None,
        json: Any = None,
        headers: Optional[Dict[str, str]] = None,
        timeout: Optional[float] = None,
        **_extra: Any,
    ) -> Optional[_Response]:
        self._check_network()
        target_url = url
        if params:
            query = urllib.parse.urlencode(params, doseq=True)
            sep = "&" if "?" in target_url else "?"
            target_url = f"{target_url}{sep}{query}"

        req_headers = dict(self._headers)
        if headers:
            req_headers.update(headers)

        body: Optional[bytes] = None
        if json is not None:
            body = _json.dumps(json).encode("utf-8")
            req_headers.setdefault("Content-Type", "application/json")
        elif data is not None:
            if isinstance(data, bytes):
                body = data
            elif isinstance(data, str):
                body = data.encode("utf-8")
            elif isinstance(data, dict):
                body = urllib.parse.urlencode(data, doseq=True).encode("utf-8")
                req_headers.setdefault("Content-Type", "application/x-www-form-urlencoded")

        req = urllib.request.Request(target_url, data=body, headers=req_headers, method=method.upper())
        handlers: list[Any] = [urllib.request.HTTPCookieProcessor(self._cookie_jar)]
        if self._proxies:
            handlers.append(urllib.request.ProxyHandler(self._proxies))
        opener = urllib.request.build_opener(*handlers)
        effective_timeout = float(timeout) if timeout is not None else self._timeout
        try:
            with opener.open(req, timeout=effective_timeout) as resp:
                raw = resp.read()
                return _Response(
                    status_code=getattr(resp, "status", 200),
                    content=raw,
                    headers=dict(resp.headers.items()),
                    url=resp.geturl(),
                )
        except urllib.error.HTTPError as err:
            raw = err.read() if hasattr(err, "read") else b""
            return _Response(
                status_code=err.code,
                content=raw,
                headers=dict(err.headers.items()) if err.headers else {},
                url=target_url,
            )

    def get_res(
        self, url: str, params: Optional[Dict[str, Any]] = None, **kwargs: Any
    ) -> Optional[_Response]:
        return self.request("GET", url, params=params, **kwargs)

    def post_res(
        self, url: str, data: Any = None, json: Any = None, **kwargs: Any
    ) -> Optional[_Response]:
        return self.request("POST", url, data=data, json=json, **kwargs)

    def put_res(
        self, url: str, data: Any = None, json: Any = None, **kwargs: Any
    ) -> Optional[_Response]:
        return self.request("PUT", url, data=data, json=json, **kwargs)

    def delete_res(self, url: str, **kwargs: Any) -> Optional[_Response]:
        return self.request("DELETE", url, **kwargs)

    def get(self, url: str, params: Optional[Dict[str, Any]] = None, **kwargs: Any) -> Optional[str]:
        res = self.get_res(url, params=params, **kwargs)
        return res.text if res is not None and res.ok else None

    def post(
        self, url: str, data: Any = None, json: Any = None, **kwargs: Any
    ) -> Optional[str]:
        res = self.post_res(url, data=data, json=json, **kwargs)
        return res.text if res is not None and res.ok else None

    def get_json(
        self, url: str, params: Optional[Dict[str, Any]] = None, **kwargs: Any
    ) -> Any:
        res = self.get_res(url, params=params, **kwargs)
        if res is None or not res.ok:
            return None
        return res.json()
