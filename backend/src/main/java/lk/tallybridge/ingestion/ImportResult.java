package lk.tallybridge.ingestion;

import java.util.List;

/**
 * What the user sees after an upload.
 *
 * @param alreadyImported true if this exact file was uploaded before, so nothing new was saved
 * @param errors          the first few bad rows
 */
public record ImportResult(long importId, String source, String fileName, Status status, boolean alreadyImported,
		int totalRows, int rowsWithErrors, List<RowError> errors) {

	public enum Status {
		/** Every row is fine. */
		COMPLETED,
		/** At least one row is bad, so none of this file's rows may be used. */
		FAILED
	}

	public record RowError(int row, String error) {
	}

}
