declare const __APP_VERSION__: string;

declare module 'kuromoji/build/kuromoji.js';

declare module 'opencc-js/dict/TSCharacters' {
  const dict: string;
  export default dict;
}
