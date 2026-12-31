declare module "*.html" {
  const text: string;
  export default text;
}
declare module "*.md" {
  const text: string;
  export default text;
}
declare module "*.wasm" {
  const path: string;
  export default path;
}
declare module "*.css";
declare module "*.ttf" {
  const path: string;
  export default path;
}
declare module "*.ttf?inline" {
  const url: string;
  export default url;
}
declare module "jpeg-js";
