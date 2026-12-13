const { readConfig } = require("./src/config");
const { createApp } = require("./src/app");

const config = readConfig();
const server = createApp({ config });

if (require.main === module) {
  server.listen(config.port, "0.0.0.0", () => {
    console.log(config.appName + " listening on " + config.port);
  });
}

module.exports = { server, createApp, readConfig };
