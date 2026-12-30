package nifi

import (
	"net/url"
	"strings"
)

func extractAdditionalInfo(simpleName string, props map[string]string, res *resolver, chain []groupScope) map[string]interface{} {
	resolved := func(key string) string {
		return res.resolve(strings.TrimSpace(props[key]), chain)
	}
	switch simpleName {
	case "HandleHttpRequest":
		path := resolved("Allowed Paths")
		info := map[string]interface{}{
			"url":  path,
			"path": path,
		}
		if methods := handleHTTPMethods(props); len(methods) > 0 {
			info["method"] = methods
		}
		if port := resolved("Listening Port"); port != "" {
			info["port"] = port
		}
		if host := resolved("Hostname"); host != "" {
			info["hostname"] = host
		}
		return pruneInfo(info)
	case "ListenHTTP":
		path := resolved("Base Path")
		info := map[string]interface{}{
			"url":    path,
			"path":   path,
			"method": []string{"POST"},
		}
		port := resolved("Listening Port")
		if port == "" {
			port = resolved("Port")
		}
		if port != "" {
			info["port"] = port
		}
		return pruneInfo(info)
	case "GetHTTP":
		raw := resolved("URL")
		info := map[string]interface{}{"url": raw}
		if path := pathFromURL(raw); path != "" {
			info["path"] = path
		}
		info["method"] = []string{"GET"}
		return pruneInfo(info)
	case "InvokeHTTP":
		raw := resolvedProps(props, []string{"Remote URL", "HTTP URL"}, res, chain)
		info := map[string]interface{}{"url": raw}
		if path := pathFromURL(raw); path != "" {
			info["path"] = path
		}
		method := resolved("HTTP Method")
		if method == "" {
			method = "GET"
		}
		info["method"] = []string{strings.ToUpper(method)}
		return pruneInfo(info)
	case "PostHTTP":
		raw := resolved("URL")
		info := map[string]interface{}{
			"url":    raw,
			"path":   pathFromURL(raw),
			"method": []string{"POST"},
		}
		return pruneInfo(info)
	case "ListS3":
		return pruneInfo(s3ReadInfo(props, res, chain, true))
	case "FetchS3Object", "GetS3ObjectMetadata", "GetS3ObjectTags":
		return pruneInfo(s3ReadInfo(props, res, chain, false))
	case "PutS3Object", "DeleteS3Object", "TagS3Object":
		return pruneInfo(s3WriteInfo(props, res, chain))
	case "CopyS3Object":
		return pruneInfo(s3CopyInfo(props, res, chain))
	default:
		return map[string]interface{}{}
	}
}

func resolvedProps(props map[string]string, keys []string, res *resolver, chain []groupScope) string {
	for _, key := range keys {
		if v := strings.TrimSpace(res.resolve(strings.TrimSpace(props[key]), chain)); v != "" {
			return v
		}
	}
	return ""
}

func handleHTTPMethods(props map[string]string) []string {
	order := []struct {
		prop   string
		method string
	}{
		{"Allow GET", "GET"},
		{"Allow POST", "POST"},
		{"Allow PUT", "PUT"},
		{"Allow DELETE", "DELETE"},
		{"Allow HEAD", "HEAD"},
		{"Allow OPTIONS", "OPTIONS"},
		{"Allow PATCH", "PATCH"},
	}
	methods := make([]string, 0, 4)
	for _, item := range order {
		if strings.EqualFold(strings.TrimSpace(props[item.prop]), "true") {
			methods = append(methods, item.method)
		}
	}
	if extra := strings.TrimSpace(props["Additional HTTP Methods"]); extra != "" {
		for _, part := range strings.Split(extra, ",") {
			if m := strings.TrimSpace(part); m != "" {
				methods = append(methods, strings.ToUpper(m))
			}
		}
	}
	return methods
}

func s3ReadInfo(props map[string]string, res *resolver, chain []groupScope, listOnly bool) map[string]interface{} {
	info := map[string]interface{}{}
	if bucket := res.resolve(strings.TrimSpace(props["Bucket"]), chain); bucket != "" {
		info["bucket"] = bucket
	}
	if !listOnly {
		if key := res.resolve(strings.TrimSpace(props["Object Key"]), chain); key != "" {
			info["key"] = key
		}
	}
	if prefix := res.resolve(strings.TrimSpace(firstProp(props, "Prefix", "prefix")), chain); prefix != "" {
		info["prefix"] = prefix
	}
	applyS3RegionEndpoint(info, props, res, chain)
	return info
}

func s3WriteInfo(props map[string]string, res *resolver, chain []groupScope) map[string]interface{} {
	info := map[string]interface{}{}
	if bucket := res.resolve(strings.TrimSpace(props["Bucket"]), chain); bucket != "" {
		info["bucket"] = bucket
	}
	if key := res.resolve(strings.TrimSpace(props["Object Key"]), chain); key != "" {
		info["key"] = key
	}
	applyS3RegionEndpoint(info, props, res, chain)
	return info
}

func s3CopyInfo(props map[string]string, res *resolver, chain []groupScope) map[string]interface{} {
	info := map[string]interface{}{}
	if bucket := res.resolve(strings.TrimSpace(props["Source Bucket"]), chain); bucket != "" {
		info["bucket"] = bucket
	}
	if key := res.resolve(strings.TrimSpace(props["Source Key"]), chain); key != "" {
		info["key"] = key
	}
	if destBucket := res.resolve(strings.TrimSpace(props["Destination Bucket"]), chain); destBucket != "" {
		info["destinationBucket"] = destBucket
	}
	if destKey := res.resolve(strings.TrimSpace(props["Destination Key"]), chain); destKey != "" {
		info["destinationKey"] = destKey
	}
	applyS3RegionEndpoint(info, props, res, chain)
	return info
}

func applyS3RegionEndpoint(info map[string]interface{}, props map[string]string, res *resolver, chain []groupScope) {
	region := res.resolve(strings.TrimSpace(props["Region"]), chain)
	if region == "use-custom-region" {
		region = res.resolve(strings.TrimSpace(props["Custom Region"]), chain)
	}
	if region != "" {
		info["region"] = region
	}
	if endpoint := res.resolve(strings.TrimSpace(props["Endpoint Override URL"]), chain); endpoint != "" {
		info["endpointOverride"] = endpoint
	}
}

func firstProp(props map[string]string, keys ...string) string {
	for _, key := range keys {
		if v := strings.TrimSpace(props[key]); v != "" {
			return v
		}
	}
	return ""
}

func pathFromURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || !strings.Contains(trimmed, "://") {
		return ""
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return ""
	}
	if u.Path == "" {
		return "/"
	}
	return u.Path
}

func pruneInfo(info map[string]interface{}) map[string]interface{} {
	out := map[string]interface{}{}
	for key, value := range info {
		if isEmptyInfoValue(value) {
			continue
		}
		out[key] = value
	}
	return out
}

func isEmptyInfoValue(value interface{}) bool {
	switch typed := value.(type) {
	case nil:
		return true
	case string:
		return strings.TrimSpace(typed) == ""
	case []string:
		return len(typed) == 0
	case []interface{}:
		return len(typed) == 0
	default:
		return false
	}
}
