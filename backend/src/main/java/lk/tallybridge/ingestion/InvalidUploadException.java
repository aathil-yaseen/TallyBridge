package lk.tallybridge.ingestion;

/** The upload cannot be used at all, so nothing is saved. The message is shown to the user. */
class InvalidUploadException extends RuntimeException {

	InvalidUploadException(String message) {
		super(message);
	}

}
