package service

import "os"

const (
	envGitBranch  = "GIT_BRANCH"
	envGitHash    = "GIT_HASH"
	envCommitTime = "COMMIT_TIME"

	unknownBackendVersion = "unknown"
)

// BackendVersionFromEnv returns the version of this image: <branch>.<commit>.<commit time>.
// CI branch tags receive these variables from tools/ci/ref-overlay; local image builds can pass them as Docker args.
func BackendVersionFromEnv() string {
	return makeBackendVersion(os.Getenv(envGitBranch), os.Getenv(envGitHash), os.Getenv(envCommitTime))
}

func makeBackendVersion(branch, hash, commitTime string) string {
	if branch == "" && hash == "" {
		return unknownBackendVersion
	}
	version := branch + "." + hash
	if commitTime != "" {
		version += "." + commitTime
	}
	return version
}
