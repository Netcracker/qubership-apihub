package controlplane

import "errors"

// ErrConfigMissing means Control Plane baseUrl or identity provider parameters are not configured.
var ErrConfigMissing = errors.New("control plane credentials are not configured")