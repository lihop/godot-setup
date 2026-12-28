const Platform = require("./Platform");
const cache = require("@actions/cache");
const core = require("@actions/core");
const exec = require("@actions/exec");
const tc = require("@actions/tool-cache");
const fs = require("fs").promises;
const glob = require("glob");
const path = require("path");
const retry = require("async-retry");

const MESA_DIST_WIN_VERSION = "25.1.6";

class Windows extends Platform {
  async preDownload() {
    await super.preDownload();
  }

  async postDownload() {
    await super.postDownload();

    // Mesa is opt-in. Its opengl32.dll prevents Godot from falling back to
    // ANGLE on runners without a GPU, which breaks windowed runs.
    if (core.getInput("mesa").toLowerCase() === "true") {
      let mesaRestoredFromCache = false;

      // Download mesa-dist-win.
      const outputdir = `${this.installDir}/mesa-dist-win`;
      core.info("Downloading mesa-dist-win...");
      const mesaAsset = `mesa3d-${MESA_DIST_WIN_VERSION}-release-msvc.7z`;
      const mesaUrl = `https://github.com/pal1000/mesa-dist-win/releases/download/${MESA_DIST_WIN_VERSION}/${mesaAsset}`;
      await retry(
        async () => await tc.downloadTool(mesaUrl, `${outputdir}/${mesaAsset}`),
        { retries: 3 },
      );
      core.info("mesa-dist-win downloaded!");

      // Extract mesa-dist-win.
      core.info("Extracting mesa-dist-win...");
      await Promise.all(
        glob
          .sync(`${this.installDir}/mesa-dist-win/*.7z`)
          .map((file) =>
            tc.extract7z(file, `${this.installDir}/mesa-dist-win`),
          ),
      );
      core.info("mesa-dist-win extracted!");

      // Symlink to mesa-dist-win libraries.
      core.info(`🔗 Creating symbolic links to mesa-dist-win libraries...`);
      const targetDir = `${this.installDir}/mesa-dist-win/${
        this._getBits() == 64 ? "x64" : "x86"
      }/`;
      core.debug(`Linking files in '${targetDir}'`);
      const dllFiles = glob.sync(`${targetDir}/*.dll`);
      core.debug("Found the following '.dll' files to link: ", dllFiles);
      await Promise.all(
        dllFiles.map(async (file) => {
          const ppath = `${this.installDir}/bin/${path.basename(file)}`;
          core.debug(`Linking '${file}' to '${ppath}'...`);
          await this._symlink(file, ppath);
        }),
      );
      core.info(`Symbolic links to mesa-dist-win libraries created!`);
    }

    // Install Scream, a virtual sound card.
    core.info(
      "Installing Scream, a virtual sound card (https://github.com/duncanthrax/scream)",
    );
    try {
      await exec.exec("powershell.exe", [
        `${__dirname}/../scripts/install_scream.ps1`,
      ]);
      core.info("Virtual sound card installed.");
    } catch (error) {
      core.error(`Failed to install virtual sound card: ${error.message}`);
    }
  }

  _getArch() {
    const arch = super._getArch();

    if (!["x86_64", "x86_32", "arm64"].includes(arch)) {
      throw new Error(`Architecture '${arch}' is not supported on Windows`);
    }

    return arch;
  }

  _getSuffix() {
    let suffix = this.mono ? "mono_win" : "win";

    if (this.arch === "arm64") {
      suffix += `dows_arm64`;
    } else {
      suffix += this._getBits();
    }

    return this.mono ? suffix : `${suffix}.exe`;
  }

  _getExportTemplatesDir() {
    return `${process.env.APPDATA}/Godot/export_templates`;
  }

  async _getSymlinkTarget() {
    if (!this.mono) return await super._getSymlinkTarget();
    const filename = path.basename(this.downloadUrl, ".zip");
    return `${await super._getSymlinkTarget()}/${filename}.exe`;
  }
}

module.exports = Windows;
