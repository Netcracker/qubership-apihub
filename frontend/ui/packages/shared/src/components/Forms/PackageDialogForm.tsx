import { type FC, useEffect } from 'react'
import { FormProvider, useForm } from 'react-hook-form'

import { EMPTY_PACKAGE, type Package, type PackageKind, WORKSPACE_KIND } from '../../entities/packages'
import { CatalogItemDialogForm, type CatalogItemDialogFormProps, type CatalogItemDialogFormValues } from './CatalogItemDialogForm'

type PackageDialogFormValues = Omit<Package, 'packageVisibility'> & CatalogItemDialogFormValues

export type PackageDialogFormProps = Omit<
  CatalogItemDialogFormProps,
  'onSubmit' | 'showParent' | 'children' | 'formError' | 'submitDisabled'
> & {
  kind: PackageKind
  onSubmit: (value: Package) => void
}

export const PackageDialogForm: FC<PackageDialogFormProps> = ({ kind, parentPackage, onSubmit, ...props }) => {
  const form = useForm<PackageDialogFormValues>({
    defaultValues: {
      ...EMPTY_PACKAGE,
      kind: kind,
      parentGroup: parentPackage?.key,
      isPrivate: false,
    },
  })

  const { resetField } = form
  const parentKey = parentPackage?.key
  const { dirtyFields } = form.formState
  useEffect(() => {
    if (props.open && kind !== WORKSPACE_KIND && parentKey && !dirtyFields.parentGroup) {
      resetField('parentGroup', { defaultValue: parentKey })
    }
  }, [props.open, kind, parentKey, dirtyFields.parentGroup, resetField])

  return (
    <FormProvider {...form}>
      <CatalogItemDialogForm
        {...props}
        parentPackage={parentPackage}
        showParent={kind !== WORKSPACE_KIND}
        onSubmit={form.handleSubmit(({ isPrivate, ...value }) => onSubmit({
          ...value,
          packageVisibility: isPrivate,
        }))}
      />
    </FormProvider>
  )
}
PackageDialogForm.displayName = 'PackageDialogForm'
