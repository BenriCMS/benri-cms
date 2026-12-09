declare module '*.html?raw' {
  const html: string;
  export default html;
}

declare module '*.rs?raw' {
  const source: string;
  export default source;
}
