"""Tests for multi-file Python plugin packages, isolation, auto-discovery, and shims."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any, Dict, Optional

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from bridge.errors import PluginError  # noqa: E402
from bridge.host import EmbeddedSession  # noqa: E402


class _FakeBridge:
    def __init__(self) -> None:
        self.data: Dict[str, Any] = {}
        self.notices: list[Dict[str, Any]] = []
        self.published: list[Dict[str, Any]] = []

    def call(self, operation: str, arguments: Optional[Dict[str, Any]] = None) -> Any:
        args = arguments or {}
        if operation == "plugin_data_save":
            self.data[args.get("key", "")] = args.get("value")
            return None
        if operation == "plugin_data_get":
            key = args.get("key")
            return dict(self.data) if key is None else self.data.get(key)
        if operation == "plugin_data_del":
            return self.data.pop(args.get("key", ""), None)
        return None

    def notify(
        self,
        title: str,
        text: str,
        channel: Optional[str] = None,
        extra: Optional[Dict[str, Any]] = None,
    ) -> Any:
        self.notices.append({"title": title, "text": text, "channel": channel, "extra": extra})
        return {}

    def publish(self, event: str, data: Optional[Dict[str, Any]] = None) -> Any:
        self.published.append({"event": event, "data": data})
        return {}


def _make_params(plugin_id: str, root: Path, *, class_name: str = "") -> Dict[str, Any]:
    return {
        "session_protocol": 1,
        "plugin_id": plugin_id,
        "instance_id": plugin_id,
        "language": "en",
        "configuration": {"ENABLED": True},
        "engine": {"version": "0.1.0"},
        "limits": {"frame_bytes": 8388608, "call_seconds": 30, "concurrent_calls": 2},
        "capabilities": {"operations": [], "network": False, "filesystem": "data_dir"},
        "root": str(root),
        "entry": "__init__.py",
        "class": class_name,
        "data_dir": str(root / "_data"),
    }


class MultiFilePluginTests(unittest.TestCase):
    def test_multifile_relative_and_package_qualified_imports_and_autodiscovery(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            pkg_dir = Path(tmp) / "media_sync"
            handlers_dir = pkg_dir / "handlers"
            handlers_dir.mkdir(parents=True)

            (pkg_dir / "base.py").write_text(
                "from app.plugins._PluginBase import _PluginBase\n"
                "\n"
                "class ImportedBasePlugin(_PluginBase):\n"
                "    plugin_name = 'ShouldNotBePicked'\n",
                encoding="utf-8",
            )
            (pkg_dir / "helper.py").write_text(
                "from app.log.logger import logger\n"
                "\n"
                "def build_tag(name: str) -> str:\n"
                "    logger.info('helper tag for %s', name)\n"
                "    return f'tag:{name}'\n",
                encoding="utf-8",
            )
            (handlers_dir / "sync.py").write_text(
                "def run_sync() -> str:\n"
                "    return 'synced'\n",
                encoding="utf-8",
            )
            (pkg_dir / "__init__.py").write_text(
                "from app.plugins._PluginBase import _PluginBase\n"
                "from app.core.config.settings import settings\n"
                "from app.core.event import eventmanager\n"
                "from app.log import logger\n"
                "from app.schemas import EventType\n"
                "from app.chain import PluginChain\n"
                "from app.utils.http import RequestUtils\n"
                "from app.db.plugindata_oper import PluginDataOper\n"
                "import app.plugins.media_sync\n"
                "from app.plugins.media_sync.helper import build_tag\n"
                "from .base import ImportedBasePlugin\n"
                "from .helper import build_tag as rel_build_tag\n"
                "from .handlers.sync import run_sync\n"
                "\n"
                "class HelperDummy(_PluginBase):\n"
                "    plugin_name = 'Dummy'\n"
                "\n"
                "class MediaSync(ImportedBasePlugin):\n"
                "    plugin_name = 'Media Sync'\n"
                "    plugin_version = '2.0.0'\n"
                "\n"
                "    def init_plugin(self, config=None):\n"
                "        self._tag = build_tag(rel_build_tag(run_sync()))\n"
                "        self._http = RequestUtils(timeout=5)\n"
                "        self._oper = PluginDataOper()\n"
                "        self._oper.save('media_sync', 'tag', self._tag)\n"
                "        logger.info('initialized %s on %s', self._tag, settings.MOVIEPILOT_VERSION)\n"
                "\n"
                "    def get_state(self):\n"
                "        return True\n"
                "\n"
                "    @eventmanager.register(EventType.PluginAction)\n"
                "    def on_action(self, event):\n"
                "        self.save_data('last_event', event.event_data)\n",
                encoding="utf-8",
            )

            bridge = _FakeBridge()
            session = EmbeddedSession(_make_params("media_sync", pkg_dir), bridge)
            try:
                descriptor = json.loads(session.descriptor_json())
                self.assertEqual(descriptor["plugin"]["name"], "Media Sync")
                self.assertEqual(descriptor["plugin"]["version"], "2.0.0")
                # Optional hooks omitted -> contributions are false, no crash on calls
                self.assertFalse(descriptor["contributions"]["form"])
                self.assertFalse(descriptor["contributions"]["page"])
                self.assertFalse(descriptor["contributions"]["routes"])
                self.assertFalse(descriptor["contributions"]["commands"])
                self.assertFalse(descriptor["contributions"]["services"])
                self.assertFalse(descriptor["contributions"]["dashboard"])

                init_resp = json.loads(session.call_json("plugin.init", json.dumps({"ENABLED": True})))
                self.assertNotIn("error", init_resp)
                self.assertEqual(bridge.data.get("tag"), "tag:tag:synced")

                state_resp = json.loads(session.call_json("plugin.state", "{}"))
                self.assertTrue(state_resp["result"])

                form_resp = json.loads(session.call_json("plugin.form", "{}"))
                self.assertEqual(form_resp["result"], [[], {}])
                page_resp = json.loads(session.call_json("plugin.page", "{}"))
                self.assertIsNone(page_resp["result"])
                routes_resp = json.loads(session.call_json("plugin.routes", "{}"))
                self.assertEqual(routes_resp["result"], [])
            finally:
                session.shutdown()

            self.assertNotIn("app.plugins.media_sync", sys.modules)
            self.assertNotIn("app.plugins.media_sync.helper", sys.modules)

    def test_concurrent_plugins_with_same_sibling_filename_and_dir_basename_are_isolated(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            # Both plugins live in a directory named "source" and both have "helper.py".
            dir_a = Path(tmp) / "a" / "source"
            dir_b = Path(tmp) / "b" / "source"
            dir_a.mkdir(parents=True)
            dir_b.mkdir(parents=True)

            (dir_a / "helper.py").write_text("VALUE = 'from_alpha'\n", encoding="utf-8")
            (dir_b / "helper.py").write_text("VALUE = 'from_beta'\n", encoding="utf-8")

            (dir_a / "__init__.py").write_text(
                "from app.plugins import _PluginBase\n"
                "from .helper import VALUE\n"
                "from app.plugins.alpha.helper import VALUE as QUALIFIED\n"
                "\n"
                "class Alpha(_PluginBase):\n"
                "    plugin_name = 'Alpha'\n"
                "    def get_state(self):\n"
                "        return True\n"
                "    def get_page(self):\n"
                "        return [{'rel': VALUE, 'qual': QUALIFIED}]\n",
                encoding="utf-8",
            )
            (dir_b / "__init__.py").write_text(
                "from app.plugins import _PluginBase\n"
                "from .helper import VALUE\n"
                "from app.plugins.beta.helper import VALUE as QUALIFIED\n"
                "\n"
                "class Beta(_PluginBase):\n"
                "    plugin_name = 'Beta'\n"
                "    def get_state(self):\n"
                "        return True\n"
                "    def get_page(self):\n"
                "        return [{'rel': VALUE, 'qual': QUALIFIED}]\n",
                encoding="utf-8",
            )

            bridge_a = _FakeBridge()
            bridge_b = _FakeBridge()
            session_a = EmbeddedSession(_make_params("alpha", dir_a), bridge_a)
            session_b = EmbeddedSession(_make_params("beta", dir_b), bridge_b)
            try:
                page_a = json.loads(session_a.call_json("plugin.page", "{}"))
                page_b = json.loads(session_b.call_json("plugin.page", "{}"))
                self.assertEqual(page_a["result"], [{"rel": "from_alpha", "qual": "from_alpha"}])
                self.assertEqual(page_b["result"], [{"rel": "from_beta", "qual": "from_beta"}])

                # Shutting down alpha must not break beta's modules or calls.
                session_a.shutdown()
                self.assertNotIn("app.plugins.alpha", sys.modules)
                self.assertNotIn("app.plugins.alpha.helper", sys.modules)
                self.assertIn("app.plugins.beta.helper", sys.modules)

                page_b_after = json.loads(session_b.call_json("plugin.page", "{}"))
                self.assertEqual(page_b_after["result"], [{"rel": "from_beta", "qual": "from_beta"}])
            finally:
                session_b.shutdown()

            self.assertNotIn("app.plugins.beta", sys.modules)
            self.assertNotIn("app.plugins.beta.helper", sys.modules)

    def test_optional_methods_returning_none_and_network_capability_guard(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            pkg_dir = Path(tmp) / "none_hooks"
            pkg_dir.mkdir(parents=True)
            (pkg_dir / "__init__.py").write_text(
                "from app.plugins import _PluginBase\n"
                "from app.utils.http import RequestUtils\n"
                "\n"
                "class NoneHooks(_PluginBase):\n"
                "    plugin_name = 'None Hooks'\n"
                "    def init_plugin(self, config=None):\n"
                "        return None\n"
                "    def get_state(self):\n"
                "        return None\n"
                "    def get_form(self):\n"
                "        return None\n"
                "    def get_page(self):\n"
                "        return None\n"
                "    def get_api(self):\n"
                "        return None\n"
                "    def get_command(self):\n"
                "        return None\n"
                "    def get_service(self):\n"
                "        return None\n"
                "    def get_dashboard(self, key, **kwargs):\n"
                "        return None\n"
                "    def stop_service(self):\n"
                "        return None\n"
                "    def get_actions(self):\n"
                "        RequestUtils().get('http://example.com')\n",
                encoding="utf-8",
            )
            session = EmbeddedSession(_make_params("none_hooks", pkg_dir), _FakeBridge())
            try:
                self.assertEqual(json.loads(session.call_json("plugin.state", "{}"))["result"], False)
                self.assertEqual(json.loads(session.call_json("plugin.form", "{}"))["result"], [[], {}])
                self.assertIsNone(json.loads(session.call_json("plugin.page", "{}"))["result"])
                self.assertIsNone(json.loads(session.call_json("plugin.routes", "{}"))["result"])
                self.assertIsNone(json.loads(session.call_json("plugin.commands", "{}"))["result"])
                self.assertIsNone(json.loads(session.call_json("plugin.services", "{}"))["result"])
                self.assertIsNone(json.loads(session.call_json("plugin.dashboard", "{}"))["result"])

                actions = json.loads(session.call_json("plugin.actions", "{}"))
                self.assertEqual(actions["error"]["code"], -32603)
                self.assertIn("network access is disabled", actions["error"]["message"])
            finally:
                session.shutdown()

    def test_concurrent_reload_and_upgrade_keeps_sys_modules_intact(self) -> None:
        import threading

        with tempfile.TemporaryDirectory() as tmp:
            v1_dir = Path(tmp) / "v1" / "SampleMarket"
            v2_dir = Path(tmp) / "v2" / "SampleMarket"
            for root, ver, prefix in ((v1_dir, "1.0.0", "Hello"), (v2_dir, "2.0.0", "Hola")):
                root.mkdir(parents=True)
                (root / "helper.py").write_text(
                    "def format_greeting(prefix: str, target: str) -> str:\n"
                    "    return f'{prefix}: {target}'\n",
                    encoding="utf-8",
                )
                (root / "__init__.py").write_text(
                    "from bridge.base import _PluginBase\n"
                    "from .helper import format_greeting\n"
                    "\n"
                    "class SampleMarket(_PluginBase):\n"
                    f"    plugin_version = '{ver}'\n"
                    "    def get_state(self):\n"
                    "        return True\n"
                    "    def get_page(self):\n"
                    f"        return [{{'text': format_greeting('{prefix}', '{ver}')}}]\n",
                    encoding="utf-8",
                )

            # Repeatedly overlap old-session shutdown with new-session load (both
            # same-root config reload and upgraded-root replacement).
            for i in range(15):
                src_a = v1_dir if i % 2 == 0 else v2_dir
                src_b = v1_dir if i % 3 == 0 else v2_dir
                expected = "Hello: 1.0.0" if src_b == v1_dir else "Hola: 2.0.0"
                s1 = EmbeddedSession(_make_params("SampleMarket", src_a), _FakeBridge())
                t = threading.Thread(target=s1.shutdown)
                t.start()
                s2 = EmbeddedSession(_make_params("SampleMarket", src_b), _FakeBridge())
                try:
                    page = json.loads(s2.call_json("plugin.page", "{}"))
                    self.assertEqual(page["result"], [{"text": expected}])
                finally:
                    t.join()
                    s2.shutdown()

            self.assertNotIn("app.plugins.SampleMarket", sys.modules)
            self.assertNotIn("app.plugins.SampleMarket.helper", sys.modules)


if __name__ == "__main__":
    unittest.main()
