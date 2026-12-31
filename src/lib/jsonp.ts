// JSONP: how a page with no server reads an API that doesn't allow cross-origin fetch.
let seq = 0;

/** Load `url(callbackName)` as a script and resolve with what it passes to the callback. */
export function jsonp<T>(url: (callback: string) => string): Promise<T> {
  return new Promise((resolve, reject) => {
    const cb = `__oo_cb${++seq}`;
    const s = document.createElement('script');
    const w = window as unknown as Record<string, unknown>;
    const done = () => {
      clearTimeout(timer);
      delete w[cb];
      s.remove();
    };
    const timer = setTimeout(() => {
      done();
      reject(new Error('Timed out'));
    }, 12000);
    w[cb] = (data: T) => {
      done();
      resolve(data);
    };
    s.onerror = () => {
      done();
      reject(new Error('Network error'));
    };
    s.referrerPolicy = 'no-referrer';
    s.src = url(cb);
    document.head.appendChild(s);
  });
}
