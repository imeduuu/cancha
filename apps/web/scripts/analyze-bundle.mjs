import { measureBundle } from "./bundle-size.mjs";

console.log(JSON.stringify(await measureBundle(), null, 2));
