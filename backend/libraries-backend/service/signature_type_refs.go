package service

import (
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

func signatureTypeRefs(signature string, inventory map[string]view.ClassKind) []view.SignatureTypeRef {
	extracted := utils.ExtractSignatureTypeRefs(signature, func(typeName string) bool {
		_, exists := inventory[typeName]
		return exists
	})
	if len(extracted) == 0 {
		return nil
	}
	refs := make([]view.SignatureTypeRef, 0, len(extracted))
	for _, item := range extracted {
		kind, exists := inventory[item.QualifiedName]
		ref := view.SignatureTypeRef{
			Start:         item.Start,
			End:           item.End,
			QualifiedName: item.QualifiedName,
		}
		if exists {
			ref.ClassId = item.QualifiedName
			ref.Kind = kind
		}
		refs = append(refs, ref)
	}
	return refs
}

func typeLinkOf(qualifiedName string, inventory map[string]view.ClassKind) view.TypeLink {
	link := view.TypeLink{QualifiedName: qualifiedName}
	if kind, ok := inventory[qualifiedName]; ok {
		link.ClassId = qualifiedName
		link.Kind = kind
	}
	return link
}
