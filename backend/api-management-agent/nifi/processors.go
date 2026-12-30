package nifi

import "strings"

const (
	apiTypeREST = "REST"
	apiTypeS3   = "S3"

	dirInbound  = "inbound"
	dirOutbound = "outbound"
)

type processorSpec struct {
	apiType   string
	direction string
}

var processorTable = map[string]processorSpec{
	"HandleHttpRequest": {apiTypeREST, dirInbound},
	"ListenHTTP":        {apiTypeREST, dirInbound},
	"GetHTTP":           {apiTypeREST, dirInbound},

	"ListS3":              {apiTypeS3, dirInbound},
	"FetchS3Object":       {apiTypeS3, dirInbound},
	"GetS3ObjectMetadata": {apiTypeS3, dirInbound},
	"GetS3ObjectTags":     {apiTypeS3, dirInbound},

	"InvokeHTTP": {apiTypeREST, dirOutbound},
	"PostHTTP":   {apiTypeREST, dirOutbound},

	"PutS3Object":    {apiTypeS3, dirOutbound},
	"DeleteS3Object": {apiTypeS3, dirOutbound},
	"TagS3Object":    {apiTypeS3, dirOutbound},
	"CopyS3Object":   {apiTypeS3, dirOutbound},
}

func classifyProcessor(processorType string) (processorSpec, bool) {
	simple := simpleTypeName(processorType)
	spec, ok := processorTable[simple]
	return spec, ok
}

func simpleTypeName(processorType string) string {
	trimmed := strings.TrimSpace(processorType)
	if index := strings.LastIndex(trimmed, "."); index >= 0 {
		return trimmed[index+1:]
	}
	return trimmed
}
