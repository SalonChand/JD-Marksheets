const path = require("path");
const { Service } = require("node-windows");
const svc = new Service({
  name: "JD Marksheets",
  script: path.join(__dirname, "server.js")
});
svc.on("uninstall", () => console.log("JD Marksheets service removed. It will no longer start on boot."));
svc.on("error", (e) => console.log("Error:", e));
svc.uninstall();
