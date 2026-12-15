package utils

import (
	"strings"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"
)

// SignatureTypeRef is one Java type token extracted from a japicmp member signature. Offsets count UTF-16
// code units so they align with JavaScript string indexing.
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
// Primitive types are omitted. Simple identifiers are retained for inventory matching by the caller.
func ExtractSignatureTypeRefs(signature string, isKnownType func(string) bool) []SignatureTypeRef {
	if signature == "" {
		return nil
	}
	var refs []SignatureTypeRef
	collectTypeRefs(signature, 0, len(signature), isKnownType, &refs)
	for i := range refs {
		refs[i].Start = utf16Offset(signature, refs[i].Start)
		refs[i].End = utf16Offset(signature, refs[i].End)
	}
	return refs
}

func collectTypeRefs(s string, start, end int, isKnownType func(string) bool, refs *[]SignatureTypeRef) {
	for i := start; i < end; {
		r, size := utf8.DecodeRuneInString(s[i:])
		if !isJavaIdentStart(r) {
			i += size
			continue
		}
		typeEnd, qualifiedName := scanJavaType(s, i, end)
		if typeEnd <= i {
			i++
			continue
		}
		if isLinkableTypeName(qualifiedName, isKnownType) {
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
				collectTypeRefs(s, genericOpen+1, genericClose, isKnownType, refs)
			}
		}
		i = typeEnd
	}
}

func scanJavaType(s string, start, end int) (int, string) {
	i := start
	nameEnd := start
	for {
		if i >= end {
			break
		}
		r, size := utf8.DecodeRuneInString(s[i:end])
		if !isJavaIdentStart(r) {
			break
		}
		for i < end {
			r, size = utf8.DecodeRuneInString(s[i:end])
			if !isJavaIdentChar(r) {
				break
			}
			i += size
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

func isLinkableTypeName(name string, isKnownType func(string) bool) bool {
	if name == "" {
		return false
	}
	if _, isPrimitive := javaPrimitiveTypes[name]; isPrimitive {
		return false
	}
	if strings.ContainsAny(name, ".$") {
		return true
	}
	return isKnownType != nil && isKnownType(name)
}

func isJavaIdentStart(r rune) bool {
	return unicode.IsLetter(r) || unicode.Is(unicode.Nl, r) || unicode.Is(unicode.Sc, r) || unicode.Is(unicode.Pc, r) || r == '$' || r == '_'
}

func isJavaIdentChar(r rune) bool {
	return isJavaIdentStart(r) || unicode.Is(unicode.Mn, r) || unicode.Is(unicode.Mc, r) || unicode.Is(unicode.Nd, r) || unicode.Is(unicode.Cf, r)
}

func utf16Offset(s string, byteOffset int) int {
	return len(utf16.Encode([]rune(s[:byteOffset])))
}
