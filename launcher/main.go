// GemmaStudio portable launcher.
// Replaces the original NSIS stub: runs the prepared app folder directly
// instead of extracting app-64.7z into %TEMP% on every launch.
//
// It also guarantees ELECTRON_RUN_AS_NODE is not inherited, which would
// otherwise force Electron into Node mode and exit silently.
package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

func main() {
	exe, err := os.Executable()
	if err != nil {
		os.Exit(1)
	}
	dir := filepath.Dir(exe)
	appExe := filepath.Join(dir, "app", "Gemma Studio Deployment.exe")
	if _, err := os.Stat(appExe); err != nil {
		os.Exit(2)
	}

	env := make([]string, 0, len(os.Environ())+3)
	for _, e := range os.Environ() {
		if strings.HasPrefix(strings.ToUpper(e), "ELECTRON_RUN_AS_NODE=") {
			continue
		}
		env = append(env, e)
	}
	env = append(env,
		"PORTABLE_EXECUTABLE_DIR="+dir,
		"PORTABLE_EXECUTABLE_FILE="+exe,
		"PORTABLE_EXECUTABLE_APP_FILENAME=GemmaStudio.exe",
	)

	cmd := exec.Command(appExe, os.Args[1:]...)
	cmd.Dir = filepath.Join(dir, "app")
	cmd.Env = env
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		if ee, ok := err.(*exec.ExitError); ok {
			os.Exit(ee.ExitCode())
		}
		os.Exit(1)
	}
}
