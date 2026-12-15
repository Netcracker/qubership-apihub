/** @jest-environment jsdom */

import { act } from "react"
import { createRoot } from "react-dom/client"
import { TitleRowContent } from "../src/components/shared-components/TitleRow/TitleRowContent"
import { TextValueVariant } from "../src/components/shared-components/TextValue/types"
import { ORIGIN_LAYOUT_SIDE } from "../src/types/internal/LayoutSide"

jest.mock("../src/components/shared-styles/preceded-by.css", () => ({}))
jest.mock("../src/components/shared-components/TitleRow/TitleRow.css", () => ({}))
jest.mock("../src/components/shared-components/TextValue/TextValue.css", () => ({}))

describe("TitleRowContent", () => {
  it.each(["ReactNode", "callback"])("hides %s titleContent when header values are disabled", kind => {
    const container = document.createElement("div")
    const root = createRoot(container)
    const callback = jest.fn(() => <h1>Hidden class</h1>)

    try {
      act(() => root.render(
        <TitleRowContent
          expandable={false}
          variant={TextValueVariant.h1}
          layoutSide={ORIGIN_LAYOUT_SIDE}
          enableHeaderValue={false}
          titleContent={kind === "callback" ? callback : <h1>Hidden class</h1>}
        />,
      ))
      expect(container.textContent).toBe("")
      expect(callback).not.toHaveBeenCalled()
    } finally {
      act(() => root.unmount())
    }
  })

  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  })

  afterAll(() => {
    Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT")
  })

  it("updates the heading when titleContent changes without unmounting", () => {
    const container = document.createElement("div")
    const root = createRoot(container)
    const props = {
      expandable: false,
      variant: TextValueVariant.h1,
      layoutSide: ORIGIN_LAYOUT_SIDE,
    }

    try {
      act(() => root.render(<TitleRowContent {...props} titleContent={<h1>First class</h1>} />))
      expect(container.querySelector("h1")?.textContent).toBe("First class")

      act(() => root.render(<TitleRowContent {...props} titleContent={<h1>Second class</h1>} />))
      expect(container.querySelector("h1")?.textContent).toBe("Second class")
    } finally {
      act(() => root.unmount())
    }
  })
})
