package controller

import (
	"net/http"

	"github.com/gorilla/mux"
)

func getStringParam(r *http.Request, p string) string {
	params := mux.Vars(r)
	return params[p]
}
