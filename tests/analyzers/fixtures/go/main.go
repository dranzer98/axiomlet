package main

import (
	"fmt"
	"os"

	"./local"
)

import "net/http"

func main() {
	fmt.Println(os.Getenv("HOME"))
	_ = local.Value
	_ = http.StatusOK
}
