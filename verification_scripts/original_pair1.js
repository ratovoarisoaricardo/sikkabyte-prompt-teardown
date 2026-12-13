// Pair 1: Original AI code run exactly as given
const feeWithGst = (fee) => (fee * 1.18).toFixed(2);

console.log("Node version:", process.version);
console.log("feeWithGst(499):", feeWithGst(499));
console.log("feeWithGst(1249.75):", feeWithGst(1249.75));
console.log("(1.005).toFixed(2):", (1.005).toFixed(2));
console.log("feeWithGst(84.75) [84.75*1.18 = 100.005]:", feeWithGst(84.75));
console.log("feeWithGst(10.05) [10.05*1.18 = 11.859]:", feeWithGst(10.05));
console.log("(1249.75 * 1.18) raw float:", 1249.75 * 1.18);
console.log("(84.75 * 1.18) raw float:", 84.75 * 1.18);
