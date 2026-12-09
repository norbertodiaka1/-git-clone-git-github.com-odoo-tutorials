import socket
from unittest import skipIf
from unittest.mock import patch

from odoo.tests import BaseCase

from odoo.addons.bus import websocket_waiter

try:
    import gevent
    import gevent.event
except ImportError:
    gevent = None


@skipIf(gevent is None, "gevent is not installed")
class TestEventedWaiter(BaseCase):
    def test_wait(self):
        self.addCleanup(gevent.get_hub().destroy, True)
        sock, peer = socket.socketpair()
        self.addCleanup(sock.close)
        self.addCleanup(peer.close)
        signal = gevent.event.Event()
        with patch.object(websocket_waiter, "gevent", gevent, create=True):
            waiter = websocket_waiter.EventedWaiter(sock, signal, timeout=0.1)
            self.addCleanup(waiter.close)
            self.assertEqual(waiter.wait(), (False, False))
            signal.set()
            self.assertEqual(waiter.wait(), (False, True))
            signal.clear()
            peer.send(b"a")
            self.assertEqual(waiter.wait(), (True, False))
            sock.recv(1)
            self.assertEqual(waiter.wait(), (False, False))
            peer.send(b"b")
            self.assertEqual(waiter.wait(), (True, False))
