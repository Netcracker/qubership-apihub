package service

import (
	"fmt"
	"slices"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type dashboardGraph map[view.VersionReference]entity.DashboardNode

func indexNodes(nodes []entity.DashboardNode) dashboardGraph {
	graph := dashboardGraph{}
	for _, node := range nodes {
		graph[view.VersionReference{DashboardId: node.DashboardId, Version: node.Version}] = node
	}
	return graph
}

func (g dashboardGraph) tree(root view.VersionReference, path []string) ([]view.ReferenceTree, error) {
	node, ok := g[root]
	if !ok || slices.Contains(path, root.DashboardId) {
		return nil, invalidParameter("references", root)
	}
	path = append(path, root.DashboardId)
	result := make([]view.ReferenceTree, 0, len(node.References))
	for _, r := range node.References {
		t := view.ReferenceTree{VersionReference: r}
		if r.DashboardId != "" {
			children, err := g.tree(r, path)
			if err != nil {
				return nil, err
			}
			t.References = children
		}
		result = append(result, t)
	}
	return result, nil
}

type serviceKey struct{ id, version, previous string }

// Match direct references by catalog ID at each service. Only an identical pair can share changes.
// Visit a shared pair along each path so its descendants retain all their paths as well.
func (g dashboardGraph) pairs(id, version, previous string) ([]view.ServicePair, error) {
	var pairs []view.ServicePair
	indexes := map[serviceKey]int{}
	var visit func(serviceKey, []string) error
	visit = func(key serviceKey, path []string) error {
		if slices.Contains(path, key.id) {
			return invalidParameter("circular reference", key.id)
		}
		path = append(slices.Clone(path), key.id)
		source, sourceFound := g[view.VersionReference{DashboardId: key.id, Version: key.previous}]
		target, targetFound := g[view.VersionReference{DashboardId: key.id, Version: key.version}]
		if key.previous != "" && !sourceFound || key.version != "" && !targetFound {
			return invalidParameter("references", key.id)
		}
		index, seen := indexes[key]
		if !seen {
			index = len(pairs)
			indexes[key] = index
			pairs = append(pairs, view.ServicePair{Id: fmt.Sprintf("p%d", index), DashboardId: key.id,
				Version: key.version, PreviousVersion: key.previous, Usage: target.Usage, PreviousUsage: source.Usage, Libraries: []view.LibraryPair{}})
		}
		pairs[index].Paths = append(pairs[index].Paths, path)
		old := map[string]string{}
		current := map[string]string{}
		refs := slices.Clone(target.References)
		for _, r := range target.References {
			current[r.ItemId()] = r.Version
		}
		for _, r := range source.References {
			old[r.ItemId()] = r.Version
			if _, exists := current[r.ItemId()]; !exists {
				refs = append(refs, r)
			}
		}
		for _, r := range refs {
			before, after := old[r.ItemId()], current[r.ItemId()]
			if r.DashboardId != "" {
				if previous != "" {
					if err := visit(serviceKey{r.DashboardId, after, before}, path); err != nil {
						return err
					}
				}
			} else if !seen {
				pairs[index].Libraries = append(pairs[index].Libraries, view.LibraryPair{LibraryId: r.LibraryId, Version: after, PreviousVersion: before})
			}
		}
		return nil
	}
	err := visit(serviceKey{id, version, previous}, nil)
	return pairs, err
}
