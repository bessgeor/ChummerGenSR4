"""Starts the build driver of GSD Path with one of its rules replaced while it runs:

    python -B side_by_side.py <dispatch_driver.py> <its arguments>

GSD Path has tasks wait for each other when they change files of the same earlier task, so that the
earlier task's check runs on each result. The harness runs every check on what a wave makes together
(wave-check.ts), so here they are built side by side. No file of GSD Path changes. If the rule can't
be replaced in a project's own copy of its scripts, the rule stays and the build is only slower.
"""
import functools
import pathlib
import sys

script = pathlib.Path(sys.argv[1]).resolve()
sys.path.insert(0, str(script.parent))
import dispatch_driver as driver  # noqa: E402

published = (script.parent / "build_state.py").read_bytes()


def replace_rule():
    state = driver.build_state
    if pathlib.Path(state.__file__).read_bytes() != published:
        return
    ready, sources = state.ready, state._regression_sources

    def replaced_only(tasks, task):
        # A task that a plan replaces by another still counts.
        return [source for source in sources(tasks, task) if source[1] or source[2]]

    @functools.wraps(ready)
    def ready_side_by_side(*args, **kwargs):
        state._regression_sources = replaced_only
        try:
            return ready(*args, **kwargs)
        finally:
            state._regression_sources = sources

    state.ready = ready_side_by_side


reload_modules = driver._reload_pinned_modules


@functools.wraps(reload_modules)
def reload_and_replace(*args, **kwargs):
    reload_modules(*args, **kwargs)
    replace_rule()


driver._reload_pinned_modules = reload_and_replace
replace_rule()
sys.argv = [str(script), *sys.argv[2:]]
raise SystemExit(driver.main())
