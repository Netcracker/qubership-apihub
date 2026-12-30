package com.netcracker.qubership.apihub.javataskconsumer.worker;

import com.netcracker.qubership.apihub.javataskconsumer.model.BuildTask;
import java.util.Map;

/**
 * Executes a single Java build task (engine dispatch).
 */
@FunctionalInterface
public interface BuildRunner {

    /**
     * Runs the task and returns the entries of the result ZIP, keyed by entry name, in the order they are
     * written.
     */
    Map<String, byte[]> execute(BuildTask task) throws Exception;
}
