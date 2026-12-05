package main

import (
	_ "embed"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

//go:embed assets.txt
var assetNames string

// Open one component at a time. Bind each check to the handle used for the
// next step so a directory replacement cannot redirect a later lookup.
func openAsset(root *os.Root, name string) (*os.File, os.FileInfo, error) {
	part, rest, nested := strings.Cut(name, "/")
	expected, err := root.Lstat(part)
	if err != nil {
		return nil, nil, err
	}
	if nested {
		if !expected.IsDir() {
			return nil, nil, os.ErrNotExist
		}
		child, err := root.OpenRoot(part)
		if err != nil {
			return nil, nil, err
		}
		defer child.Close()
		actual, err := child.Stat(".")
		if err != nil || !os.SameFile(expected, actual) {
			return nil, nil, os.ErrNotExist
		}
		return openAsset(child, rest)
	}
	if !expected.Mode().IsRegular() {
		return nil, nil, os.ErrNotExist
	}
	file, err := root.Open(part)
	if err != nil {
		return nil, nil, err
	}
	actual, err := file.Stat()
	if err != nil || !os.SameFile(expected, actual) {
		file.Close()
		return nil, nil, os.ErrNotExist
	}
	return file, actual, nil
}

func openBrowser(url string) error {
	switch runtime.GOOS {
	case "darwin":
		return exec.Command("/usr/bin/open", url).Run()
	case "windows":
		return exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url).Run()
	default:
		return exec.Command("xdg-open", url).Run()
	}
}

func main() {
	port := flag.Int("port", 8000, "local port")
	noBrowser := flag.Bool("no-browser", false, "start without opening a browser tab")
	flag.Parse()
	log.SetFlags(0)
	if *port < 1 || *port > 65535 {
		log.Fatal("--port must be between 1 and 65535")
	}

	executable, err := os.Executable()
	if err != nil {
		log.Fatal(err)
	}
	appDir := filepath.Dir(filepath.Dir(executable))
	if _, err := os.Stat(filepath.Join(appDir, "index.html")); err != nil {
		log.Fatal("Could not find index.html. Extract the whole ZIP and run the launcher from its launchers folder.")
	}

	address := net.JoinHostPort("127.0.0.1", strconv.Itoa(*port))
	listener, err := net.Listen("tcp4", address)
	if err != nil {
		log.Fatalf("Could not start at %s (%v). Try a different --port.", address, err)
	}
	defer listener.Close()

	root, err := os.OpenRoot(appDir)
	if err != nil {
		log.Fatal(err)
	}
	defer root.Close()
	assets := map[string]string{"/": "index.html"}
	for _, name := range strings.Fields(assetNames) {
		assets["/"+name] = name
	}
	server := &http.Server{
		ReadHeaderTimeout: 5 * time.Second,
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Host != address {
				http.Error(w, "Use the local address printed by the launcher.", http.StatusBadRequest)
				return
			}
			if r.Method != http.MethodGet && r.Method != http.MethodHead {
				w.Header().Set("Allow", "GET, HEAD")
				http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
				return
			}
			name, ok := assets[r.URL.Path]
			if !ok {
				http.NotFound(w, r)
				return
			}
			file, info, err := openAsset(root, name)
			if err != nil {
				http.NotFound(w, r)
				return
			}
			defer file.Close()
			switch filepath.Ext(name) {
			case ".js", ".mjs":
				w.Header().Set("Content-Type", "text/javascript")
			case ".wasm":
				w.Header().Set("Content-Type", "application/wasm")
			}
			http.ServeContent(w, r, name, info.ModTime(), file)
		}),
	}
	url := "http://" + address + "/"
	fmt.Printf("Local chat is running at %s\nPress Ctrl+C or close this window to stop.\n", url)
	if !*noBrowser {
		go func() {
			if err := openBrowser(url); err != nil {
				log.Printf("Open %s in your browser.", url)
			}
		}()
	}
	log.Fatal(server.Serve(listener))
}
