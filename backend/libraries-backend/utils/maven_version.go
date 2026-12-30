package utils

import "strings"

type mavenItemKind uint8

const (
	mavenNumericItem mavenItemKind = iota
	mavenQualifierItem
	mavenListItem
	mavenCombinationItem
)

type mavenVersionItem struct {
	kind     mavenItemKind
	value    string
	number   string
	children *mavenVersionList
}

type mavenVersionList struct {
	items []mavenVersionItem
}

// CompareMavenVersions compares Maven versions and returns -1, 0, or 1 when left is older than, equal to,
// or newer than right. It follows Maven's numeric, nested-list, and qualifier ordering.
func CompareMavenVersions(left, right string) int {
	return parseMavenVersion(left).compare(parseMavenVersion(right))
}

func parseMavenVersion(version string) *mavenVersionList {
	version = strings.ToLower(strings.TrimSpace(version))
	root := &mavenVersionList{}
	current := root
	stack := []*mavenVersionList{root}
	isDigit := false
	isCombination := false
	start := 0

	for i := 0; i < len(version); i++ {
		char := version[i]
		switch {
		case char == '.':
			if i == start {
				current.items = append(current.items, numericItem("0"))
			} else {
				current.items = append(current.items, parseMavenItem(isCombination, isDigit, version[start:i]))
			}
			isCombination = false
			start = i + 1
		case char == '-':
			if i == start {
				current.items = append(current.items, numericItem("0"))
			} else if !isDigit && i < len(version)-1 && isASCIIDigit(version[i+1]) {
				isCombination = true
				continue
			} else {
				current.items = append(current.items, parseMavenItem(isCombination, isDigit, version[start:i]))
			}
			start = i + 1
			if len(current.items) > 0 {
				current = appendMavenList(current)
				stack = append(stack, current)
			}
			isCombination = false
		case isASCIIDigit(char):
			if !isDigit && i > start {
				isCombination = true
				if len(current.items) > 0 {
					current = appendMavenList(current)
					stack = append(stack, current)
				}
			}
			isDigit = true
		default:
			if isDigit && i > start {
				current.items = append(current.items, parseMavenItem(isCombination, true, version[start:i]))
				start = i
				current = appendMavenList(current)
				stack = append(stack, current)
				isCombination = false
			}
			isDigit = false
		}
	}

	if len(version) > start {
		if !isDigit && len(current.items) > 0 {
			current = appendMavenList(current)
			stack = append(stack, current)
		}
		current.items = append(current.items, parseMavenItem(isCombination, isDigit, version[start:]))
	}
	for i := len(stack) - 1; i >= 0; i-- {
		stack[i].normalize()
	}
	return root
}

func appendMavenList(parent *mavenVersionList) *mavenVersionList {
	child := &mavenVersionList{}
	parent.items = append(parent.items, mavenVersionItem{kind: mavenListItem, children: child})
	return child
}

func parseMavenItem(combination, numeric bool, value string) mavenVersionItem {
	if combination {
		value = strings.ReplaceAll(value, "-", "")
		for i := 0; i < len(value); i++ {
			if isASCIIDigit(value[i]) {
				return mavenVersionItem{
					kind:   mavenCombinationItem,
					value:  normalizeMavenQualifier(value[:i], true),
					number: trimNumericZeros(value[i:]),
				}
			}
		}
	}
	if numeric {
		return numericItem(trimNumericZeros(value))
	}
	return mavenVersionItem{kind: mavenQualifierItem, value: normalizeMavenQualifier(value, false)}
}

func numericItem(value string) mavenVersionItem {
	return mavenVersionItem{kind: mavenNumericItem, value: trimNumericZeros(value)}
}

func normalizeMavenQualifier(qualifier string, followedByDigit bool) string {
	if followedByDigit && len(qualifier) == 1 {
		switch qualifier {
		case "a":
			qualifier = "alpha"
		case "b":
			qualifier = "beta"
		case "m":
			qualifier = "milestone"
		}
	}
	switch qualifier {
	case "cr":
		return "rc"
	case "ga", "final", "release":
		return ""
	default:
		return qualifier
	}
}

func (list *mavenVersionList) normalize() {
	for i := len(list.items) - 1; i >= 0; i-- {
		if !list.items[i].isNull() {
			continue
		}
		if i == len(list.items)-1 || list.items[i+1].kind == mavenQualifierItem {
			list.items = append(list.items[:i], list.items[i+1:]...)
			continue
		}
		if list.items[i+1].kind == mavenListItem && len(list.items[i+1].children.items) > 0 {
			first := list.items[i+1].children.items[0].kind
			if first == mavenCombinationItem || first == mavenQualifierItem {
				list.items = append(list.items[:i], list.items[i+1:]...)
			}
		}
	}
	if len(list.items) == 1 && list.items[0].kind == mavenListItem {
		list.items = list.items[0].children.items
	}
}

func (list *mavenVersionList) compare(other *mavenVersionList) int {
	for i := 0; i < len(list.items) || i < len(other.items); i++ {
		var left, right *mavenVersionItem
		if i < len(list.items) {
			left = &list.items[i]
		}
		if i < len(other.items) {
			right = &other.items[i]
		}
		if comparison := compareMavenItems(left, right); comparison != 0 {
			return comparison
		}
	}
	return 0
}

func (item mavenVersionItem) isNull() bool {
	switch item.kind {
	case mavenNumericItem:
		return item.value == "0"
	case mavenQualifierItem:
		return item.value == ""
	case mavenListItem:
		return len(item.children.items) == 0
	default:
		return false
	}
}

func compareMavenItems(left, right *mavenVersionItem) int {
	if left == nil {
		if right == nil {
			return 0
		}
		return -compareMavenItemToNull(*right)
	}
	if right == nil {
		return compareMavenItemToNull(*left)
	}
	if left.kind == mavenNumericItem && right.kind == mavenNumericItem {
		return compareNumericStrings(left.value, right.value)
	}
	if left.kind == mavenQualifierItem && right.kind == mavenQualifierItem {
		return compareMavenQualifiers(left.value, right.value)
	}
	if left.kind == mavenListItem && right.kind == mavenListItem {
		return left.children.compare(right.children)
	}
	if left.kind == mavenCombinationItem && right.kind == mavenCombinationItem {
		if result := compareMavenQualifiers(left.value, right.value); result != 0 {
			return result
		}
		return compareNumericStrings(left.number, right.number)
	}
	if left.kind == mavenNumericItem || right.kind == mavenNumericItem {
		if left.kind == mavenNumericItem {
			return 1
		}
		return -1
	}
	if left.kind == mavenListItem || right.kind == mavenListItem {
		if left.kind == mavenListItem {
			return compareMavenListToScalar(left.children, right)
		}
		return -compareMavenListToScalar(right.children, left)
	}
	if left.kind == mavenCombinationItem {
		return compareCombinationToItem(*left, *right)
	}
	return -compareCombinationToItem(*right, *left)
}

func compareMavenItemToNull(item mavenVersionItem) int {
	switch item.kind {
	case mavenNumericItem:
		return compareNumericStrings(item.value, "0")
	case mavenQualifierItem:
		return compareMavenQualifiers(item.value, "")
	case mavenListItem:
		for i := range item.children.items {
			if result := compareMavenItemToNull(item.children.items[i]); result != 0 {
				return result
			}
		}
		return 0
	case mavenCombinationItem:
		if result := compareMavenQualifiers(item.value, ""); result != 0 {
			return result
		}
		return compareNumericStrings(item.number, "0")
	default:
		return 0
	}
}

func compareMavenListToScalar(list *mavenVersionList, scalar *mavenVersionItem) int {
	result := 0
	if len(list.items) == 0 {
		result = -compareMavenItemToNull(*scalar)
	} else {
		result = compareMavenItems(&list.items[0], scalar)
	}
	for i := 1; result == 0 && i < len(list.items); i++ {
		result = compareMavenItemToNull(list.items[i])
	}
	return result
}

func compareCombinationToItem(combination, other mavenVersionItem) int {
	switch other.kind {
	case mavenNumericItem:
		return -1
	case mavenQualifierItem:
		if result := compareMavenQualifiers(combination.value, other.value); result != 0 {
			return result
		}
		if compareMavenQualifiers(combination.value, "") == 0 {
			return compareNumericStrings(combination.number, "0")
		}
		return 1
	case mavenListItem:
		return -compareMavenListToScalar(other.children, &combination)
	case mavenCombinationItem:
		if result := compareMavenQualifiers(combination.value, other.value); result != 0 {
			return result
		}
		return compareNumericStrings(combination.number, other.number)
	default:
		return 0
	}
}

func compareMavenQualifiers(left, right string) int {
	return strings.Compare(comparableMavenQualifier(left), comparableMavenQualifier(right))
}

func comparableMavenQualifier(qualifier string) string {
	qualifiers := []string{"alpha", "beta", "milestone", "rc", "snapshot", "", "sp"}
	for index, known := range qualifiers {
		if qualifier == known {
			return string(rune('0' + index))
		}
	}
	return "7-" + qualifier
}

func compareNumericStrings(left, right string) int {
	if len(left) < len(right) {
		return -1
	}
	if len(left) > len(right) {
		return 1
	}
	return strings.Compare(left, right)
}

func trimNumericZeros(value string) string {
	trimmed := strings.TrimLeft(value, "0")
	if trimmed == "" {
		return "0"
	}
	return trimmed
}

func isASCIIDigit(char byte) bool {
	return char >= '0' && char <= '9'
}
