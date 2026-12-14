/* luci-theme-flux — data adapter: real LuCI ubus RPC with Mock fallback */
(function (F) {
  'use strict';

  /* Detect a real router: either inside LuCI, or the local CGI bridge is
   * reachable.  The standalone preview page on the router has no window.L,
   * so probe the bridge instead of relying on the URL / LuCI globals. */
  function inLuCI() {
    return !!(window.L && window.L.env && /cgi-bin\/luci/.test(window.location.href));
  }
  function hasBridge() {
    // Only attempt on http(s) pages served from a router host (not file://).
    return /^https?:/.test(window.location.protocol);
  }

  const rpc = {
    call(method, params) {
      return new Promise((resolve, reject) => {
        if (!window.L || !L.rpc) return reject(new Error('no LuCI RPC'));
        L.rpc.declare({
          object: method[0],
          method: method[1],
          params: params || [],
          expect: { '': {} }
        })(...[], {})
          .then(resolve).catch(reject);
      });
    }
  };

  let adapter = null;

  F.initData = async function () {
    // Try the live CGI bridge whenever we're on an http(s) page (covers both
    // the LuCI shell and the standalone preview page hosted on the router).
    // createLiveAdapter probes the endpoint and returns {ok:false} when the
    // bridge is absent (e.g. desktop file:// preview), so desktop stays Mock.
    if (inLuCI() || hasBridge()) {
      try {
        if (typeof F.createLiveAdapter === 'function') {
          const live = await F.createLiveAdapter();
          if (live && live.ok) { adapter = live; return adapter; }
        }
      } catch (e) { console.warn('[flux] live adapter failed, using mock', e); }
    }
    adapter = F.mock;
    F.mock.isMock = true;
    return adapter;
  };

  F.data = function () { return adapter || F.mock; };
  F.snapshot = function () { return F.data().data; };
})(window.Flux);
