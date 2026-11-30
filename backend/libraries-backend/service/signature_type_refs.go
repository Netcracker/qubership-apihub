package service

import (
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

func signatureTypeRefs(signature string, inventory map[string]struct{}) []view.SignatureTypeRef {
	extracted := utils.ExtractSignatureTypeRefs(signature)
	if len(extracted) == 0 {
		return nil
	}
	refs := make([]view.SignatureTypeRef, 0, len(extracted))
	for _, item := range extracted {
		ref := view.SignatureTypeRef{
			Start:         item.Start,
			End:           item.End,
			QualifiedName: item.QualifiedName,
		}
		if _, ok := inventory[item.QualifiedName]; ok {
			ref.ClassId = item.QualifiedName
		}
		refs = append(refs, ref)
	}
	return refs
}