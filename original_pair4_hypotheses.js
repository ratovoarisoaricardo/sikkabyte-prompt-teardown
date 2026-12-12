// Pair 4: Testing two hypotheses for the HTTP 422 error
const serverPanRegex = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

// Hypothesis A: Test server regex against the exact request body sent
const sentBody = {
  name: "farzana mulla",
  pan: "abcde1234f",
  dob: "1994-03-12",
  mobile: "98xxxxxx47",
  email: "farzana.m@example.com",
};
console.log("Hypothesis A - regex match on sent pan ('abcde1234f'):", serverPanRegex.test(sentBody.pan));
console.log("Hypothesis A - regex match on uppercase ('ABCDE1234F'):", serverPanRegex.test(sentBody.pan.toUpperCase()));

// Hypothesis B: Test client normalisation code on a valid customer form
const sampleValidForms = [
  { name: "  Sample Customer ", pan: "ABCDE1234F", dob: "1994-03-12", mobile: "9800000001", email: "user@example.com" },
  { name: "Test User", pan: " BNZPM2501F ", dob: "1990-01-01", mobile: "9900000002", email: "test@example.com" },
  { name: "Invalid User", pan: "12345ABCDE", dob: "1992-05-10", mobile: "9700000003", email: "bad@example.com" },
];

const normalise = (v) => v.trim().toLowerCase();

for (const form of sampleValidForms) {
  const rawValid = serverPanRegex.test(form.pan.trim());
  const body = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, normalise(v)]));
  const sentValid = serverPanRegex.test(body.pan);
  console.log(`Form pan='${form.pan}' -> rawValid=${rawValid} | after normalise='${body.pan}' -> serverRegex=${sentValid}`);
}
