const path = require("path");
const { Service } = require("node-windows");

const svc = new Service({
  name: "JD Marksheets",
  description: "John Dewey Marksheets school server (auto-starts on boot).",
  script: path.join(__dirname, "server.js"),
  nodeOptions: [],
  workingDirectory: __dirname,
  env: [{ name: "PORT", value: "4100" }]
});

svc.on("install", () => {
  console.log("Installed. Starting service...");
  svc.start();
});
svc.on("alreadyinstalled", () => console.log("Service is already installed. Run uninstall-service.bat first if you want to reinstall."));
svc.on("start", () => {
  console.log("");
  console.log("  JD Marksheets is now running in the background.");
  console.log("  It will start automatically every time the laptop turns on.");
  console.log("  Open it at http://localhost:4100");
  console.log("");
});
svc.on("error", (e) => console.log("Service error:", e));

svc.install();
