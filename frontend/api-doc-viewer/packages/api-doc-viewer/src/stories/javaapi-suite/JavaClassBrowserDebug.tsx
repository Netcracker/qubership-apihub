import { cn } from '@apihub/utils/common/cn'
import { JavaClassViewer } from '@apihub/components/JavaClassViewer/JavaClassViewer'
import type { NavigationLinkComponent } from '@apihub/components/shared-components/DefaultNavigationLink/DefaultNavigationLink'
import { JavaTypeReferences } from '@netcracker/qubership-apihub-next-data-model/shared/javaapi/type-references'
import { FC, useEffect, useMemo, useState } from 'react'
import { API_DIFF, API_DIFF_ENRICHED, API_REPORT, API_REPORT_ENRICHED, javaClassKey } from './java-samples-common'
import { javaStoryNavigationLinkBuilder } from './java-story-navigation'

export type JavaClassBrowserDebugProps = { sample: 'report' | 'diff' | 'enriched' | 'diff-enriched' }

const SAMPLES = {
  report: API_REPORT,
  diff: API_DIFF,
  enriched: API_REPORT_ENRICHED,
  'diff-enriched': API_DIFF_ENRICHED,
}

/* Clicking a type reference opens that class, the way a host router would */
export const JavaClassBrowserDebug: FC<JavaClassBrowserDebugProps> = ({ sample }) => {
  const source = SAMPLES[sample]
  const classNames = useMemo(() => [...JavaTypeReferences.collectJavaApiClassNames(source)].sort(), [source])
  const [className, setClassName] = useState(classNames[0] ?? '')
  const [notice, setNotice] = useState<string>()
  const selectedClassName = classNames.includes(className) ? className : classNames[0] ?? ''

  useEffect(() => {
    setNotice(undefined)
  }, [sample])

  const StoryNavigationLink: NavigationLinkComponent = useMemo(
    () => ({ href, className: linkClassName, title, children }) => (
      <a
        href={href}
        className={cn(linkClassName)}
        title={title}
        onClick={event => {
          event.preventDefault()
          const target = href.slice(1)
          if (classNames.includes(target)) {
            setClassName(target)
            setNotice(undefined)
          } else {
            setNotice(`Reference target "${target}" has no rows in this sample.`)
          }
        }}
      >
        {children}
      </a>
    ),
    [classNames],
  )

  return (
    <div className={cn('flex flex-col gap-4')}>
      <select
        aria-label="Class"
        value={selectedClassName}
        onChange={event => {
          setClassName(event.target.value)
          setNotice(undefined)
        }}
        style={{ maxWidth: 720 }}
      >
        {classNames.map(name => <option key={name} value={name}>{name}</option>)}
      </select>
      {notice && <p className={cn('text-sm')} role="status">{notice}</p>}
      <JavaClassViewer
        source={source}
        classKey={javaClassKey(selectedClassName)}
        navigationLinkBuilder={javaStoryNavigationLinkBuilder}
        navigationLinkComponent={StoryNavigationLink}
        devMode={true}
      />
    </div>
  )
}
