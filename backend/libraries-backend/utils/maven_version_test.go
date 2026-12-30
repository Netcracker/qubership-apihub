package utils

import "testing"

func TestCompareMavenVersions(t *testing.T) {
	tests := []struct {
		name  string
		left  string
		right string
		want  int
	}{
		{name: "multi digit numeric segment", left: "2.10.0", right: "2.9.0", want: 1},
		{name: "older release", left: "2.16.0", right: "2.18.2", want: -1},
		{name: "alpha before beta", left: "1.0-alpha", right: "1.0-beta", want: -1},
		{name: "beta before milestone", left: "1.0-beta", right: "1.0-milestone", want: -1},
		{name: "milestone before release candidate", left: "1.0-milestone", right: "1.0-rc", want: -1},
		{name: "release candidate before snapshot", left: "1.0-rc", right: "1.0-snapshot", want: -1},
		{name: "release candidate before release", left: "1.0-rc1", right: "1.0", want: -1},
		{name: "snapshot before release", left: "1.0-snapshot", right: "1.0", want: -1},
		{name: "release before service pack", left: "1.0", right: "1.0-sp", want: -1},
		{name: "numeric qualifier suffix", left: "1.0-rc2", right: "1.0-rc10", want: -1},
		{name: "hyphen numeric qualifier", left: "1.0-1", right: "1.0.1", want: -1},
		{name: "combined alpha qualifier", left: "1.0-a1", right: "1.0-alpha2", want: -1},
		{name: "release aliases", left: "1.0-ga", right: "1.0", want: 0},
		{name: "case insensitive", left: "1.0-RC1", right: "1.0-rc2", want: -1},
		{name: "trailing zero segments", left: "1.0.0", right: "1", want: 0},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := CompareMavenVersions(test.left, test.right); got != test.want {
				t.Errorf("CompareMavenVersions(%q, %q) = %d, want %d", test.left, test.right, got, test.want)
			}
		})
	}
}
