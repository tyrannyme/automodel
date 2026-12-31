// Asks about a finished model and exports nothing.
import cannon, { bones, clips, parts, sockets } from "model";

console.log(Object.keys(cannon), cannon["gun.wheelL"]);
console.log(clips);
console.table(parts.map(({ name, size }) => ({ name, size })));
console.log({ bones, sockets });
