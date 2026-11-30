package utils

import "strings"

// SignatureTypeRef is one fully-qualified Java type token extracted from a japicmp member signature.
// Byte offsets match the API signature string; they are safe for ASCII type names.
type SignatureTypeRef struct {
	Start         int
	End           int
	QualifiedName string
}

var javaPrimitiveTypes = map[string]struct{}{
	"boolean": {},
	"byte":    {},
	"char":    {},
	"double":  {},
	"float":   {},
	"int":     {},
	"long":    {},
	"short":   {},
	"void":    {},
}

// ExtractSignatureTypeRefs finds Java type names in a japicmp method, constructor, or field signature.
// Primitive types and simple identifiers without a package segment are omitted.
func ExtractSignatureTypeRefs(signature string) []SignatureTypeRef {
	if signature == "" {
		return nil
	}
	var refs []SignatureTypeRef
	collectTypeRefs(signature, 0, len(signature), &refs)
	return refs
}

func collectTypeRefs(s string, start, end int, refs *[]SignatureTypeRef) {
	for i := start; i < end; {
		if !isJavaIdentStart(s[i]) {
			i++
			continue
		}
		typeEnd, qualifiedName := scanJavaType(s, i, end)
		if typeEnd <= i {
			i++
			continue
		}
		if isLinkableTypeName(qualifiedName) {
			nameEnd := i + len(qualifiedName)
			*refs = append(*refs, SignatureTypeRef{
				Start:         i,
				End:           nameEnd,
				QualifiedName: qualifiedName,
			})
		}
		nameEnd := i + len(qualifiedName)
		genericOpen := indexByte(s, nameEnd, typeEnd, '<')
		if genericOpen >= 0 {
			genericClose := indexMatchingAngle(s, genericOpen, typeEnd)
			if genericClose > genericOpen {
				collectTypeRefs(s, genericOpen+1, genericClose, refs)
			}
		}
		i = typeEnd
	}
}

func scanJavaType(s string, start, end int) (int, string) {
	i := start
	nameEnd := start
	for {
		if i >= end || !isJavaIdentStart(s[i]) {
			break
		}
		for i < end && isJavaIdentChar(s[i]) {
			i++
		}
		nameEnd = i
		if i < end && (s[i] == '.' || s[i] == '$') {
			i++
			continue
		}
		break
	}
	qualifiedName := s[start:nameEnd]
	if nameEnd == start {
		return start, ""
	}
	for i+1 < end && s[i] == '[' && s[i+1] == ']' {
		i += 2
	}
	if i+2 < end && s[i] == '.' && s[i+1] == '.' && s[i+2] == '.' {
		i += 3
	}
	if i < end && s[i] == '<' {
		depth := 1
		j := i + 1
		for j < end && depth > 0 {
			switch s[j] {
			case '<':
				depth++
			case '>':
				depth--
			}
			j++
		}
		if depth == 0 {
			i = j
		}
	}
	return i, qualifiedName
}

func indexByte(s string, start, end int, b byte) int {
	for i := start; i < end; i++ {
		if s[i] == b {
			return i
		}
	}
	return -1
}

func indexMatchingAngle(s string, open, limit int) int {
	if open >= limit || s[open] != '<' {
		return -1
	}
	depth := 1
	for j := open + 1; j < limit; j++ {
		switch s[j] {
		case '<':
			depth++
		case '>':
			depth--
			if depth == 0 {
				return j
			}
		}
	}
	return -1
}

func isLinkableTypeName(name string) bool {
	if name == "" {
		return false
	}
	if _, isPrimitive := javaPrimitiveTypes[name]; isPrimitive {
		return false
	}
	return strings.Contains(name, ".") || strings.Contains(name, "$")
}

func isJavaIdentStart(b byte) bool {
	return (b >= 'a' && b <= 'z') || (b >= 'A' && b <= 'Z') || b == '_' || b == '$'
}

func isJavaIdentChar(b byte) bool {
	return isJavaIdentStart(b) || (b >= '0' && b <= '9')
}