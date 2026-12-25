'use strict';
const path = require('path').win32;

// Only allow a close request for the foreground game captured before showing Lobby.
function matchesGame(image, target) {
  if (!image || !path.isAbsolute(image)) return false;
  const file = path.normalize(image).toLowerCase();
  if (target.dir && path.isAbsolute(target.dir)) {
    const dir = path.normalize(target.dir).toLowerCase();
    if (path.basename(dir) === 'common') return false;
    const rel = path.relative(dir, file);
    return dir !== path.parse(dir).root && !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
  }
  if (target.exe && path.isAbsolute(target.exe) && file === path.normalize(target.exe).toLowerCase()) return true;
  return !!target.track && path.basename(file) === target.track.toLowerCase();
}

function create() {
  const k = require('koffi');
  const user = k.load('user32.dll');
  const kernel = k.load('kernel32.dll');
  const foreground = user.func('void * __stdcall GetForegroundWindow()');
  const shell = k.load('shell32.dll');
  const queryState = shell.func('int32 __stdcall SHQueryUserNotificationState(_Out_ int32 *state)');
  const owner = user.func('uint32 __stdcall GetWindowThreadProcessId(void *hwnd, _Out_ uint32 *pid)');
  const post = user.func('int __stdcall PostMessageW(void *hwnd, uint32 msg, uintptr_t w, intptr_t l)');
  const focus = user.func('int __stdcall SetForegroundWindow(void *hwnd)');
  const open = kernel.func('void * __stdcall OpenProcess(uint32 access, int inherit, uint32 pid)');
  const query = kernel.func('int __stdcall QueryFullProcessImageNameW(void *proc, uint32 flags, void *name, _Inout_ uint32 *size)');
  const close = kernel.func('int __stdcall CloseHandle(void *handle)');
  const key = user.func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 flags, uintptr_t extra)');
  const rect = user.func('int __stdcall GetWindowRect(void *hwnd, void *bounds)');
  const mediaKeys = { previous: 0xb1, pause: 0xb3, next: 0xb0 };
  function inspect(hwnd) {
    const pid = [0];
    if (!hwnd || !owner(hwnd, pid) || !pid[0] || pid[0] === process.pid) return null;
    const handle = open(0x1000, 0, pid[0]); // PROCESS_QUERY_LIMITED_INFORMATION
    if (!handle) return null;
    try {
      const size = [32768], name = Buffer.alloc(size[0] * 2);
      if (!query(handle, 0, name, size)) return null;
      const bounds = Buffer.alloc(16);
      const point = rect(hwnd, bounds) ? {
        x: Math.floor((bounds.readInt32LE(0) + bounds.readInt32LE(8)) / 2),
        y: Math.floor((bounds.readInt32LE(4) + bounds.readInt32LE(12)) / 2),
      } : null;
      return { hwnd, pid: pid[0], image: name.toString('utf16le', 0, size[0] * 2), point };
    } finally { close(handle); }
  }
  function valid(game) {
    const current = game && inspect(game.hwnd);
    return current && current.pid === game.pid && current.image === game.image;
  }
  let audio;
  return {
    fullscreen() {
      const state = [0];
      // QUNS_RUNNING_D3D_FULL_SCREEN also covers exclusive games we cannot inspect.
      return queryState(state) === 0 && state[0] === 3 ? foreground() : null;
    },
    stillForeground(hwnd) {
      const current = foreground();
      return !!current && k.address(current) === k.address(hwnd);
    },
    capture(target) {
      const game = inspect(foreground());
      return game && matchesGame(game.image, target) ? game : null;
    },
    restore(game) { if (valid(game)) focus(game.hwnd); },
    requestClose(game) { return !!valid(game) && !!post(game.hwnd, 0x10, 0, 0); }, // WM_CLOSE
    media(action) {
      if (!Object.hasOwn(mediaKeys, action)) return;
      key(mediaKeys[action], 0, 1, 0);
      key(mediaKeys[action], 0, 3, 0);
    },
    volume(value) {
      audio ||= endpointVolume(k);
      return audio(value);
    },
  };
}

// Windows Core Audio. Reacquire the default output on each operation so switching
// headphones works without restarting Lobby. COM methods use the Windows x64 ABI.
function endpointVolume(k) {
  const ole = k.load('ole32.dll');
  const init = ole.func('int32 __stdcall CoInitializeEx(void *reserved, uint32 flags)');
  const uninit = ole.func('void __stdcall CoUninitialize()');
  const create = ole.func('int32 __stdcall CoCreateInstance(const void *clsid, void *outer, uint32 ctx, const void *iid, _Out_ void **out)');
  const parse = ole.func('int32 __stdcall CLSIDFromString(const char16_t *str, void *id)');
  function guid(str) {
    const buf = Buffer.alloc(16);
    if (parse(str, buf) < 0) throw Error('Invalid GUID');
    return buf;
  }
  const cls = guid('{BCDE0395-E52F-467C-8E3D-C4579291692E}');
  const enumerator = guid('{A95664D2-9614-4F35-A746-DE8DB63617E6}');
  const endpoint = guid('{5CDF2C82-841E-4546-9722-0CF74078229A}');
  function method(index, args) {
    const proto = k.proto('int32 __stdcall AudioMethod' + index + '(void *self' + args + ')');
    return (self, ...values) => {
      const table = k.decode(self, 'void *');
      const fn = k.decode(table, index * k.sizeof('void *'), 'void *');
      if (k.call(fn, proto, self, ...values) < 0) throw Error('Core Audio unavailable');
    };
  }
  const release = method(2, '');
  const getDevice = method(4, ', int flow, int role, _Out_ void **out');
  const activate = method(3, ', const void *iid, uint32 ctx, void *params, _Out_ void **out');
  const setScalar = method(7, ', float value, void *context');
  const getScalar = method(9, ', _Out_ float *value');
  return value => {
    const hr = init(null, 2);
    if (hr < 0 && hr !== -2147417850) return null; // RPC_E_CHANGED_MODE: COM already initialized
    const devices = [null], device = [null], volume = [null], level = [0];
    try {
      if (create(cls, null, 1, enumerator, devices) < 0) return null;
      getDevice(devices[0], 0, 1, device);
      activate(device[0], endpoint, 23, null, volume);
      if (Number.isFinite(value)) setScalar(volume[0], Math.max(0, Math.min(100, value)) / 100, null);
      getScalar(volume[0], level);
      return Math.round(level[0] * 100);
    } finally {
      for (const [ptr] of [volume, device, devices]) if (ptr) release(ptr);
      if (hr >= 0) uninit();
    }
  };
}

module.exports = { create, matchesGame };
